// e2e da rodada assistida (banco falso, /api/rodada e /api/investigar simulados, dados inventados)
const { chromium } = require("playwright");
const fs = require("fs"), http = require("http"), path = require("path");
const root = path.join(__dirname, "..", "..");
const TELAS = process.env.TELAS || "/tmp";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; const f = path.join(root, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".html") ? "text/html" : f.endsWith(".json") ? "application/json" : "application/javascript" }); r.end(b); }); }).listen(0);
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const extra = {
  comunidades: { c3: { nome: "Comunidade Verde", goms: "Gabi" } },
  cegs: {
    g6: { nome: "Álbum Azul", comunidade: "Comunidade Azul", gom: "Duda", grupo: "Grupo Azul Caixa 2", planilha: "https://example.com/planilha-album", conferidoEm: iso(-9), status: "Em andamento" },
    g1: { nome: "Caixa 2 PHP", comunidade: "Comunidade Azul", gom: "Gabi", grupo: "Grupo Azul Caixa 2", planilha: "https://example.com/planilha-azul", conferidoEm: iso(-12), status: "Em andamento" },
    g4: { nome: "Set Lua", comunidade: "Comunidade Verde", gom: "Gabi", grupo: "Grupo Verde Lua", conferidoEm: iso(-3) },
    g5: { nome: "Hoje Já", comunidade: "Comunidade Verde", gom: "Gabi", conferidoEm: iso(0) }
  },
  itens: {
    i5: { item: "Lua set", membro: "Felix", ceg: "Set Lua", comunidade: "Comunidade Verde", status: "Envio liberado" },
    i8: { item: "Aninha pc", membro: "Felix", ceg: "Sem Cadastro", comunidade: "Outra", status: "Garantido" },
    i7: { item: "Hoje set", membro: "HAN", ceg: "Hoje Já", comunidade: "Comunidade Verde", status: "Garantido" }
  },
  cobrancas: {
    k1: { referente: "frete", ceg: "Caixa 2 PHP", comunidade: "Comunidade Azul", valor: 18.4, status: "Pendente", prazo: iso(-3), pix: "chave-inventada-123", compOnde: "caminho secreto" },
    k2: { referente: "taxa", ceg: "Set Lua", comunidade: "Comunidade Verde", valor: 9.9, status: "Pendente", prazo: iso(4) }
  },
  caixa: { "app-1": { estado: "lida", registros: [{ destino: "cobrancas", acao: "paga", alvo: "k1", referente: "frete", valor: 18.4, estado: "pendente", confianca: "alta", trecho: "Lari pago" }] } }
};
const PLANILHA = { cadastrada: true, temPlanilha: true, lida: true, achouNome: true, abas: [{ aba: "Frete", cabecalho: "nome;item;valor", linhas: ["Lari;frete;18,40", "Lari;taxa;3,00"], mais: 2 }], cobrancas: [{ id: "k1", achou: true }] };
(async () => {
  const base = `http://127.0.0.1:${srv.address().port}`, b = await chromium.launch(), out = [];
  const ok = (c, m) => { out.push((c ? "ok   " : "FALHA ") + m); if (!c) process.exitCode = 1; };
  for (const [nome, vp] of [["desktop", { width: 1280, height: 900 }], ["celular", { width: 400, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 }); const pg = await ctx.newPage();
    const erros = []; pg.on("pageerror", e => erros.push(e.message)); pg.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });
    for (const p of ["**/backend.js", "**/@supabase/**"]) await pg.route(p, r => r.fulfill({ contentType: "application/javascript", body: "" }));
    await pg.route("**/fonts.g*/**", r => r.abort());
    const pedidos = []; let invCorpo = null;
    await pg.route("**/api/rodada", async r => { const c = JSON.parse(r.request().postData()); pedidos.push(c); await new Promise(x => setTimeout(x, c.ceg === "Álbum Azul" ? 900 : 150)); r.fulfill({ contentType: "application/json", body: JSON.stringify(c.ceg === "Álbum Azul" ? { cadastrada: true, temPlanilha: true, lida: true, achouNome: false, abas: [], cobrancas: [] } : PLANILHA) }); });
    await pg.route("**/api/investigar", async r => { invCorpo = JSON.parse(r.request().postData()); r.fulfill({ contentType: "application/json", body: JSON.stringify({ id: "app-1", resumo: "frete pago", ceg: { nome: "Caixa 2 PHP", comunidade: "Comunidade Azul", gom: "Gabi", ondeOlhar: "Grupo Azul Caixa 2" }, totalDevido: 0, semValor: 0, candidatas: [], pergunta: "", registros: [{ destino: "cobrancas", acao: "paga", alvo: "k1", referente: "frete", valor: 18.4, estado: "pendente", confianca: "alta", trecho: "Lari pago" }] }) }); });
    await pg.addInitScript(`window.__seedExtra=${JSON.stringify(extra)}`);
    await pg.addInitScript({ path: __dirname + "/banco-falso.js" });
    await pg.goto(base + "/#agora"); await pg.waitForSelector(".rdbtn");
    const g = async (col, id) => pg.evaluate(([c, i]) => window.__store[c].get(i), [col, id]);
    const btxt = await pg.locator(".rdbtn").innerText();
    ok(/Começar a rodada/.test(btxt) && /3 comunidades, uma por vez · 5 CEGs/.test(btxt) && /1 já conferida hoje/.test(btxt), `${nome}: botão na Agora (${btxt.replace(/\n/g, " | ")})`);
    // CEGs: lista com "conferida há N dias" / "hoje"
    await pg.goto(base + "/#cegs"); await pg.reload(); await pg.waitForSelector("#gq"); await pg.fill("#gq", "a"); await pg.waitForTimeout(600); await pg.waitForSelector("button.ceg");
    const lista = await pg.locator("#main").innerText();
    ok(/conferida há 12 dias/.test(lista) && /conferida hoje/.test(lista) && /conferida há 3 dias/.test(lista), `${nome}: lista de CEGs mostra conferida hoje / há N dias`);
    await pg.goto(base + "/#agora"); await pg.reload(); await pg.waitForSelector(".rdbtn");
    // Agora: a ação de conferir é por comunidade
    const conf = pg.locator('[data-agi="v:Comunidade Azul"]');
    ok(await conf.count() === 1 && /2 CEGs pra conferir/.test(await conf.innerText()), `${nome}: Agora junta as CEGs sem conferir da comunidade numa ação só`);
    // intro
    const sheet = () => pg.locator("#shB").innerText(), espera = re => pg.waitForFunction(x => new RegExp(x).test(document.querySelector("#shB").innerText), re);
    await pg.click(".rdbtn"); await pg.waitForSelector("[data-rdgo]");
    let sh = await sheet();
    ok(/3 comunidades/.test(sh) && /5 CEGs/.test(sh) && /R\$\s?28,30/.test(sh), `${nome}: intro por comunidade com total devido`);
    ok(!/Hoje Já/.test(sh) && /já foi conferida hoje/.test(sh), `${nome}: CEG conferida hoje fica de fora`);
    ok(await pg.locator("#shB .row .av").count() === 3, `${nome}: uma linha por comunidade, com ícone`);
    await pg.screenshot({ path: `${TELAS}/rodada-intro-${nome}.png` });
    await pg.click("[data-rdgo]"); await pg.waitForSelector(".rdact");
    // 1ª comunidade: a da cobrança vencida, com as duas CEGs juntas
    sh = await sheet();
    ok(/1 de 3/.test(sh) && /Comunidade Azul/.test(sh) && /Caixa 2 PHP/.test(sh) && /Álbum/.test(sh), `${nome}: 1ª comunidade é a da cobrança vencida, com as 2 CEGs`);
    ok(await pg.locator("#shB [data-rdc]").count() === 2 && /Caixa 2 PHP/.test(await pg.locator("#shB [data-rdc]").first().innerText()), `${nome}: CEG com cobrança vencida vem primeiro`);
    ok(!/Variados 7/.test(sh), `${nome}: CEG já encerrada não aparece`);
    const tags = await pg.locator("#shB .gtag").evaluateAll(els => els.map(e => ({ av: !!e.querySelector(".av"), com: e.querySelector(".gtc")?.textContent, gom: e.querySelector(".gtg")?.textContent })));
    ok(tags.length === 2 && tags.every(t => t.av && t.com && t.gom), `${nome}: GOM sempre com ícone + comunidade, e em cada CEG quando há mais de uma`);
    ok(await pg.locator("#shB .rdonde").count() === 1 && /Grupo Azul Caixa 2/.test(await pg.locator("#shB .rdonde").innerText()), `${nome}: grupo repetido aparece uma vez só em Onde olhar`);
    ok(/frete/.test(sh) && /R\$\s?18,40/.test(sh) && /venceu há 3 dias/.test(sh), `${nome}: cobrança aberta com valor e prazo`);
    ok(/claim · 1/.test(sh) && /com a GOM · 1/.test(sh), `${nome}: itens por fase`);
    // abre os detalhes de uma CEG enquanto a outra ainda carrega: não pode fechar
    await espera("Planilha: 4 linhas suas"); await pg.locator("#shB .rdpl summary").first().click(); await espera("Lari;frete;18,40"); await espera("seu nome não aparece");
    sh = await sheet();
    ok(/Lari;frete;18,40/.test(sh) && /\+ 2 linhas/.test(sh) && /na planilha/.test(sh), `${nome}: planilha aberta continua aberta quando a outra termina de carregar`);
    ok(pedidos.length === 2 && pedidos.every(p => p.comunidade === "Comunidade Azul"), `${nome}: leu a planilha das 2 CEGs, uma vez cada`);
    ok(!/chave-inventada|caminho secreto|pix/i.test(sh), `${nome}: sem pix nem caminho de comprovante`);
    ok(await pg.evaluate(() => document.querySelector("#shB").scrollWidth <= document.querySelector("#shB").clientWidth), `${nome}: nada estoura na largura`);
    await pg.evaluate(() => document.querySelector("#shB").scrollTop = 0); await pg.screenshot({ path: `${TELAS}/rodada-comunidade-${nome}.png` });
    await pg.evaluate(() => document.querySelector("#shB").scrollTop = 9999); await pg.screenshot({ path: `${TELAS}/rodada-comunidade-fim-${nome}.png` });
    // Nada novo vale pras duas CEGs; desfazer volta as duas
    ok(/Nada novo nas 2 CEGs/.test(sh), `${nome}: botão diz quantas CEGs vai marcar`);
    await pg.click('[data-rdnada="nada"]'); await espera("2 de 3");
    ok((await g("cegs", "g1")).conferidoEm === iso(0) && (await g("cegs", "g6")).conferidoEm === iso(0), `${nome}: 'Nada novo' marca as 2 CEGs da comunidade`);
    ok((await g("cegs", "g4")).conferidoEm === iso(-3), `${nome}: não mexe em CEG de outra comunidade`);
    ok((await g("cegs", "g1")).grupo === "Grupo Azul Caixa 2", `${nome}: só mexeu em conferidoEm`);
    await pg.click(".rdund"); await espera("1 de 3");
    ok((await g("cegs", "g1")).conferidoEm === iso(-12) && (await g("cegs", "g6")).conferidoEm === iso(-9), `${nome}: desfazer volta a data das 2`);
    // falha no meio: nenhuma fica marcada
    await pg.evaluate(() => { const s = window.__store.cegs, set = s.set.bind(s); window.__set = set; s.set = (id, d) => { if (id === "g6") throw new Error("falha"); return set(id, d); }; });
    await pg.click('[data-rdnada="nada"]'); await pg.waitForTimeout(300);
    ok((await g("cegs", "g1")).conferidoEm === iso(-12) && /1 de 3/.test(await sheet()), `${nome}: se uma CEG falha, nenhuma fica marcada`);
    await pg.evaluate(() => { delete window.__store.cegs.set; });
    // Tem novidade: o robô só recebe a comunidade e descobre a CEG
    await pg.click("[data-rdnov]"); await pg.fill("#rdt", "Lari pagou o frete da caixa 2"); await pg.click("[data-rdler]");
    await pg.waitForSelector("#shB [data-cxa=aceitar]");
    ok(invCorpo && invCorpo.texto.includes("pagou o frete") && invCorpo.comunidade === "Comunidade Azul" && !invCorpo.cegForcada, `${nome}: manda a mensagem com a comunidade`);
    ok((await g("cobrancas", "k1")).status === "Pendente", `${nome}: o robô só sugere, nada mudou ainda`);
    await pg.locator("#shB .reg").scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${TELAS}/rodada-novidade-${nome}.png` });
    await pg.click("#shB [data-cxa=aceitar]"); await pg.waitForTimeout(400);
    ok((await g("cobrancas", "k1")).status === "Paga", `${nome}: aceitar grava (fluxo existente)`);
    await pg.click("[data-rdoutra]"); ok(await pg.locator("#rdt").inputValue() === "" && /1 de 3/.test(await sheet()), `${nome}: dá pra ler outra mensagem na mesma comunidade`);
    await pg.click('[data-rdnada="anotei"]'); await espera("2 de 3");
    ok((await g("cegs", "g1")).conferidoEm === iso(0) && (await g("cegs", "g6")).conferidoEm === iso(0), `${nome}: 'Pronto, anotei' marca a comunidade`);
    // 2ª comunidade: Verde
    sh = await sheet();
    ok(/Set Lua/.test(sh) && /não tem planilha/i.test(sh) && /Grupo Verde Lua/.test(sh) && /envio liberado/i.test(sh), `${nome}: CEG sem planilha avisa e mostra onde olhar`);
    ok(/Já conferida hoje: Hoje Já/.test(sh), `${nome}: mostra o que já foi conferido hoje na comunidade`);
    await pg.click('.rdc [data-cst]'); await pg.waitForTimeout(350);
    ok((await g("cobrancas", "k2")).status === "Paga", `${nome}: 'Paguei' reaproveita o fluxo existente`);
    await pg.click(".undo"); await pg.waitForTimeout(300);
    ok((await g("cobrancas", "k2")).status === "Pendente", `${nome}: desfazer o Paguei`);
    await pg.click("[data-rdpular]"); await espera("3 de 3");
    ok((await g("cegs", "g4")).conferidoEm === iso(-3), `${nome}: 'Pular' não grava nada`);
    // 3ª: Outra, com uma CEG cadastrada e uma não
    sh = await sheet();
    ok(/Sem Cadastro/.test(sh) && /ainda não está cadastrada/.test(sh) && /Set Seung/.test(sh), `${nome}: CEG sem cadastro entra junto na comunidade`);
    await pg.click("#sheet .x"); await pg.waitForTimeout(300); const cont = await pg.locator(".rdbtn").innerText(); await pg.click(".rdbtn");
    ok(/Continuar a rodada/.test(cont) && /parou em Outra, 3ª de 3 comunidades/.test(cont) && /3 de 3/.test(await sheet()), `${nome}: reabrir continua de onde parou`);
    await pg.click('[data-rdnada="nada"]'); await pg.waitForSelector(".rdsum.big");
    const cad = () => pg.evaluate(() => [...window.__store.cegs.values()].filter(c => c.nome === "Sem Cadastro"));
    ok((await cad()).length === 1 && (await cad())[0].conferidoEm === iso(0), `${nome}: 'Nada novo' cadastra a CEG com conferidoEm`);
    sh = await sheet();
    ok(/Comunidades conferidas/.test(sh) && /2 de 3/.test(sh) && /4 CEGs/.test(sh) && /ficaram pra depois/i.test(sh) && /Comunidade Verde/.test(sh), `${nome}: placar por comunidade`);
    ok(/R\$\s?9,90/.test(sh) && /1 \(R\$\s?18,40\)/.test(sh), `${nome}: placar com quanto devo e o que foi pago`);
    await pg.screenshot({ path: `${TELAS}/rodada-placar-${nome}.png` });
    await pg.click("#shB [data-rddesf]"); await espera("3 de 3");
    ok((await cad()).length === 0, `${nome}: desfazer apaga a CEG que foi cadastrada na rodada`);
    // página da comunidade: volta na Verde, que tinha ficado pra depois
    await pg.click("#sheet .x"); await pg.click('[data-tab="cegs"]:visible'); await pg.fill("#gq", ""); await pg.locator('[data-gc="Comunidade Verde"]').first().click();
    await pg.click('[data-rdcom="Comunidade Verde"]'); await pg.waitForSelector(".rdact");
    ok(/2 de 3/.test(await sheet()) && /Set Lua/.test(await sheet()), `${nome}: 'Conferir esta comunidade' abre a rodada nela, mesmo pulada`);
    await pg.click("#sheet .x"); await pg.click('[data-tab="agora"]:visible');
    // Agora: conferi todas da comunidade de uma vez
    await pg.evaluate(([a, b]) => { const s = window.__store.cegs; s.set("g1", { ...s.get("g1"), conferidoEm: a }); s.set("g6", { ...s.get("g6"), conferidoEm: b }); const c = window.__store.cobrancas; c.set("k1", { ...c.get("k1"), conferidoEm: null }); window.__fire("cobrancas"); window.__fire("cegs"); }, [iso(-12), iso(-9)]);
    await pg.waitForSelector('[data-agi="v:Comunidade Azul"]'); await pg.click('[data-agi="v:Comunidade Azul"]'); await pg.waitForSelector("[data-conferi]");
    ok(/conferi as 2, está igual/.test(await pg.locator(".agq").innerText()), `${nome}: ação da Agora lista as 2 CEGs`);
    await pg.screenshot({ path: `${TELAS}/rodada-agora-${nome}.png` });
    await pg.click("[data-conferi]"); await pg.waitForTimeout(300);
    ok((await g("cegs", "g1")).conferidoEm === iso(0) && (await g("cegs", "g6")).conferidoEm === iso(0), `${nome}: 'conferi, está igual' vale pra comunidade`);
    ok(erros.length === 0, `${nome}: sem erro no console ${erros.join(" | ")}`);
    await ctx.close();
  }
  console.log(out.join("\n")); await b.close(); srv.close();
})();
