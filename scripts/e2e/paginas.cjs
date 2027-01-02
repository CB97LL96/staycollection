// e2e das páginas avulsas (ler, importar, antigo) nos dois modelos: backend.js de verdade, tabelas
// servidas por um Supabase falso. Confere que cada página lê e grava no modelo ligado.
const { chromium } = require("playwright");
const fs = require("fs"), http = require("http"), path = require("path");
const root = path.join(__dirname, "..", ".."), modelo = process.env.E2E_MODELO === "v2" ? "v2" : "docs";
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split("?")[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".html") ? "text/html" : f.endsWith(".json") ? "application/json" : "application/javascript" }); r.end(b); }); }).listen(0);
const falso = `(()=>{const V2=${modelo === "v2"};
const T=window.__T={docs:[],comunidades:[],cegs:[]};
if(V2){T.comunidades.push({id:"com-c1",nome:"Comunidade Nova",legado:{nome:"Comunidade Nova"}});T.cegs.push({id:"ceg-g1",nome:"CEG Nova",comunidade_id:"com-c1",legado:{nome:"CEG Nova"}});}
else T.docs.push({col:"comunidades",id:"c1",data:{nome:"Comunidade Nova"}},{col:"cegs",id:"g1",data:{nome:"CEG Nova"}});
const sess={access_token:"t",user:{id:"u",email:"e"}};
const from=t=>({select(){let f=()=>true;const q={eq(k,v){const a=f;f=r=>a(r)&&r[k]===v;return q},in(k,v){const a=f;f=r=>a(r)&&v.includes(r[k]);return q},order(){return q},range:async(a,b)=>({data:(T[t]||[]).filter(f).slice(a,b+1),error:null}),then(ok){ok({data:(T[t]||[]).filter(f),error:null})}};return q},upsert:async x=>{T[t].push(...[].concat(x));return{error:null}}});
const canal=()=>{const c={on(){return c},subscribe(){return c}};return c};
window.__rpc=[];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:sess}}),onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}},signInWithOAuth:async()=>({})},from,channel:canal,rpc:async(n,a)=>{window.__rpc.push(a.p);return{error:null}},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:""}})})}})};})()`;
(async () => {
  const base = `http://127.0.0.1:${srv.address().port}`, b = await chromium.launch(); const ok = (c, m) => { console.log((c ? "ok   " : "FALHA ") + m); if (!c) process.exitCode = 1; };
  const abrir = async (p) => {
    const pg = await b.newPage(); pg.erros = []; pg.on("pageerror", (e) => pg.erros.push(e.message));
    await pg.route((u) => u.hostname !== "127.0.0.1", (r) => /supabase/.test(r.request().url()) ? r.fulfill({ contentType: "application/javascript", body: falso }) : r.abort());
    await pg.route("**/config.js", (r) => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(path.join(root, "config.js"), "utf8").replace(/dataModel: "\w+"/, `dataModel: "${modelo}"`) }));
    await pg.goto(`${base}/${p}`); await pg.waitForTimeout(500); return pg;
  };
  let pg = await abrir("ler.html"), corpo = null;
  ok(await pg.evaluate(() => window.stay.modelo) === modelo, `ler: usa o modelo ${modelo}`);
  await pg.route("**/api/ler", (r) => { corpo = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: '{"registros":[]}' }); });
  await pg.evaluate(() => { document.querySelector("#fonte").value = "oi"; document.querySelector("#ler").click(); }); await pg.waitForTimeout(600);
  ok(corpo && corpo.contexto.comunidades[0] === "Comunidade Nova" && corpo.contexto.cegs[0] === "CEG Nova", "ler: manda os nomes atuais das comunidades e CEGs");
  ok(!pg.erros.length, "ler: sem erro " + pg.erros.join("|")); await pg.close();
  pg = await abrir("importar.html");
  await pg.locator("#arq").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ colecoes: { comunidades: { c9: { nome: "Importada" } } } })) });
  await pg.waitForFunction(() => !document.querySelector("#ir").disabled); await pg.evaluate(() => document.querySelector("#ir").click()); await pg.waitForTimeout(600);
  const onde = await pg.evaluate(() => ({ docs: JSON.stringify(window.__T.docs).includes("Importada"), v2: JSON.stringify(window.__rpc).includes("Importada") }));
  ok(onde.docs === (modelo === "docs") && onde.v2 === (modelo === "v2"), "importar: grava só no modelo ligado"); ok(!pg.erros.length, "importar: sem erro " + pg.erros.join("|")); await pg.close();
  pg = await abrir("antigo.html");
  ok(await pg.evaluate(() => window.stay.modelo) === modelo && !pg.erros.length, "antigo: abre no modelo ligado, sem erro " + pg.erros.join("|"));
  await b.close(); srv.close();
})();
