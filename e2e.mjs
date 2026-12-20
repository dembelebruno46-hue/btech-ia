import http from "node:http";import fs from "node:fs";import path from "node:path";
import worker from "../src/worker.js";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const { chromium }=require("/opt/npm-tools/node_modules/playwright");
const enc=new TextEncoder();
const FICHE={ci:"Les habitations",theme:"La case",rlp:"Les repas",contenu:["Exploitation"],opo:["Au terme de la séance, l'élève doit être capable de nommer la case."],pre:"Où dort Moussa ?",technique:"T.C",document:"Livre",materiel:"Craie",texte:"Fanta vit dans une case.",rows:[{m:"Lisez",a:"Exploitation",e:"Les élèves lisent."}],expl:["Une case est une maison."],mots:{nom:["case"],verbe:["vivre"],adjectif:["ronde"],autre:[]},eval:["Emploie case. (Ma case est ronde.)"]};
const realFetch=globalThis.fetch;let calls=0;
globalThis.fetch=async(u,o)=>{if(String(u).includes("api.anthropic.com")){calls++;const t=JSON.stringify(FICHE);const parts=[t.slice(0,60),t.slice(60)];
 return new Response(new ReadableStream({async start(c){for(const p of parts){c.enqueue(enc.encode("data: "+JSON.stringify({type:"content_block_delta",delta:{type:"text_delta",text:p}})+"\n\n"));await new Promise(r=>setTimeout(r,50))}c.enqueue(enc.encode('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n'));c.close()}}))}return realFetch(u,o)};
const types={".html":"text/html",".js":"text/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const ASSETS={fetch:async r=>{let p=new URL(r.url).pathname;if(p==="/")p="/index.html";const f=path.join("public",p);if(!fs.existsSync(f))return new Response("nf",{status:404});return new Response(fs.readFileSync(f),{headers:{"content-type":types[path.extname(f)]||"application/octet-stream"}})}};
const srv=http.createServer(async(q,s)=>{const chunks=[];for await(const c of q)chunks.push(c);const url="http://localhost:8799"+q.url;
 const r=await worker.fetch(new Request(url,{method:q.method,headers:q.headers,body:["GET","HEAD"].includes(q.method)?undefined:Buffer.concat(chunks)}),{ASSETS,ANTHROPIC_API_KEY:"TEST-SECRET"},{});
 s.writeHead(r.status,Object.fromEntries(r.headers));if(r.body){for await(const c of r.body)s.write(c)}s.end()}).listen(8799);
const b=await chromium.launch({executablePath:"/usr/bin/google-chrome",args:["--no-sandbox"]});
const ctx=await b.newContext({viewport:{width:390,height:800},acceptDownloads:true,serviceWorkers:"allow"});
const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));p.on("console",m=>{if(m.type()==="error")errs.push("console:"+m.text())});
const ok=(c,m)=>{console.log((c?"OK  ":"FAIL")+" "+m);if(!c)process.exitCode=1};
await p.goto("http://localhost:8799/");
ok(await p.title()==="B-TECH IA – Assistant pédagogique malien","page chargée");
ok((await (await ctx.request.get("http://localhost:8799/manifest.webmanifest")).json()).display==="standalone","manifest servi");
await p.evaluate(()=>navigator.serviceWorker.ready);ok(true,"service worker actif");
// fiche
await p.click(".card:nth-child(1)");await p.fill('input[placeholder^="Ex."]',"La case");await p.selectOption("select >> nth=1","voc");
await p.click("text=✨ Générer");await p.waitForSelector(".paper",{timeout:15000});
ok(calls===1,"génération via Worker (flux)");
const html=await p.content();ok(!html.includes("TEST-SECRET"),"clé absente du HTML");
// docx
let [d]=await Promise.all([p.waitForEvent("download"),p.click("text=⬇ Word")]);
const f1="/tmp/e2e.docx";await d.saveAs(f1);ok(fs.statSync(f1).size>5000&&d.suggestedFilename().endsWith(".docx"),"Word téléchargé "+d.suggestedFilename()+" "+fs.statSync(f1).size+" o");
// pdf : html2pdf indisponible hors-ligne ici -> repli impression
await p.evaluate(()=>{window.__printed=0;window.print=()=>{window.__printed++}});
await p.click("text=⬇ PDF");await p.waitForTimeout(2500);
console.log("INFO PDF: print fallback appelé =",await p.evaluate(()=>window.__printed));
// sauvegarde
await p.click("#bdocs");ok(await p.locator(".li").count()===1,"document dans Mes documents");
await p.reload();await p.click("#bdocs");ok(await p.locator(".li").count()===1,"document conservé après rechargement");
await p.click("#bset");
let [d2]=await Promise.all([p.waitForEvent("download"),p.click("text=⬇ Sauvegarder mes documents")]);await d2.saveAs("/tmp/bk.json");
const bk=JSON.parse(fs.readFileSync("/tmp/bk.json","utf8"));ok(bk.docs.length===1,"sauvegarde JSON");
await p.click("#back");await p.click("#bdocs");await p.click('button[aria-label="Supprimer"]');ok(await p.locator(".li").count()===0,"suppression");
await p.click("#bset");await p.setInputFiles('input[type=file]',"/tmp/bk.json");await p.waitForTimeout(400);
await p.click("#back");await p.click("#bdocs");ok(await p.locator(".li").count()===1,"restauration");
// hors ligne
await ctx.setOffline(true);await p.reload();ok((await p.locator("h2").first().textContent()).includes("Bonjour"),"application ouverte hors connexion");
await p.click(".card:nth-child(1)");await p.fill('input[placeholder^="Ex."]',"X");await p.click("text=✨ Générer");await p.waitForTimeout(500);
ok((await p.locator(".err").first().textContent()).includes("connexion"),"message clair hors connexion");
await ctx.setOffline(false);
// chaque bouton de l'accueil/formulaires
for(const i of [1,2,3,4]){await p.goto("http://localhost:8799/");await p.click(`.card:nth-child(${i})`);ok(await p.locator(".btn.w").count()>0,"formulaire type "+i)}
ok(errs.length===0,"aucune erreur JS "+JSON.stringify(errs));
await b.close();srv.close();
