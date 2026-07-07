// ==========================================
// CONFIGURAÇÃO DO CLIENTE SUPABASE
// ==========================================
let supabaseClient;

// Gerenciamento simples de sessão local (apenas para persistência de tela na aba)
function obterSessaoAtiva() {
    return JSON.parse(localStorage.getItem('sessao_ativa'));
}

// Ouvinte principal para garantir que tudo carregou perfeitamente
window.addEventListener("load", () => {
    if (window.supabase) {
        // Inicializa o cliente do Supabase
        supabaseClient = window.supabase.createClient(
            "https://jobtzfqutvdkbbuubapa.supabase.co", 
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpvYnR6ZnF1dHZka2JidXViYXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMxMDgyMjMsImV4cCI6MjA5ODY4NDIyM30.BOGktX0xsvuV3S4HgfOczGMlgrzu7SrW6c-qn0pQ67I"
        );
        
        // Executa a primeira carga de dados assim que abre a página
        atualizarPainelAtivo();
        
        // CONFIGURAÇÃO REALTIME FORÇADA (Sem filtros de tabela para garantir broadcast total)
        supabaseClient
            .channel('fluxo-realtime-hortifruti')
            .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
                console.log("🔥 [REALTIME GLOBAL] Alteração detetada no banco:", payload);
                atualizarPainelAtivo();
            })
            .subscribe((status) => {
                console.log("Status da conexão Supabase Realtime:", status);
            });
            
        console.log("Supabase Realtime monitorando todas as tabelas em modo broadcast!");
    } else {
        console.error("Erro crítico: A biblioteca do Supabase não pôde ser carregada pelo CDN.");
    }
});

// Força a renderização absoluta de todas as tabelas existentes no DOM, ignorando classes CSS
async function atualizarPainelAtivo() {
    if (!supabaseClient) return; 
    
    // Atualiza badges de notificações se o elemento existir
    await atualizarBadgeNotificacoesAdmin();
    
    // Renderiza tudo o que estiver disponível no HTML da página atual de forma assíncrona pura
    try {
        await Promise.all([
            renderizarDemandasAdmin(),
            renderizarOfertasNoAdmin(),
            renderizarEstoqueAdmin(),
            renderizarAuditoriaAdmin(),
            renderizarFornecedoresAdmin(),
            renderizarChamadosAdmin(),
            renderizarOfertasFornecedor(),
            renderizarListaPedidosParaFornecedor()
        ]);
        console.log("🔄 Painéis atualizados com sucesso via Realtime.");
    } catch (err) {
        console.warn("Aviso na atualização em tempo real (algum elemento pode não estar no DOM):", err);
    }
}

async function registrarMovimentacao(tipo, produto, quantidade, unidade, custoUnitario, origemDestino) {
    if (!supabaseClient) return;
    await supabaseClient.from('movimentacoes').insert([{
        tipo, produto, quantidade, unidade, custo_unitario: custoUnitario, origem_destino: origemDestino
    }]);
    atualizarPainelAtivo();
}

// ==========================================
// FLUXO DE CHAMADOS DE RESET DE SENHA
// ==========================================
async function fornecedorSolicitarResetSenha(event) {
    event.preventDefault();
    if (!supabaseClient) return;
    const email = prompt("Insira o seu E-mail Corporativo cadastrado:");
    if (!email) return;

    const { data: usuario, error } = await supabaseClient
        .from('usuarios')
        .select('*')
        .eq('email', email)
        .eq('tipo', 'fornecedor')
        .maybeSingle();

    if (error || !usuario) {
        alert("Erro: E-mail não localizado na base de fornecedores.");
        return;
    }

    const { error: insertError } = await supabaseClient
        .from('chamados_reset')
        .insert([{ nome: usuario.nome, email: email }]);

    if (insertError) {
        alert("Você já possui uma solicitação em andamento ou ocorreu um erro.");
        return;
    }

    alert("Solicitação enviada! Aguarde a liberação do administrador.");
    atualizarPainelAtivo();
}

async function atualizarBadgeNotificacoesAdmin() {
    const badge = document.getElementById('badge-alertas');
    if (!badge || !supabaseClient) return;

    const { count, error } = await supabaseClient
        .from('chamados_reset')
        .select('*', { count: 'exact', head: true });

    if (!error && count > 0) {
        badge.innerText = count;
        badge.style.display = 'inline-block';
    } else {
        badge.style.display = 'none';
    }
}

async function renderizarChamadosAdmin() {
    const tbody = document.getElementById('tabela-chamados-admin-corpo');
    if (!tbody || !supabaseClient) return;

    const { data: chamados } = await supabaseClient
        .from('chamados_reset')
        .select('*')
        .order('criado_em', { ascending: false });

    tbody.innerHTML = '';

    if (!chamados || chamados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#666; padding: 20px;">Nenhum chamado de redefinição pendente.</td></tr>`;
        return;
    }

    chamados.forEach(c => {
        const dataFormatada = new Date(c.criado_em).toLocaleString('pt-BR');
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-size:0.9rem; color:#555;">${dataFormatada}</td>
            <td><strong>${c.nome}</strong></td>
            <td><code>${c.email}</code></td>
            <td>
                <div class="botoes-acoes-chamado">
                    <button class="btn-chamado-autorizar" onclick="adminResolverChamadoReset('${c.email}', true)">
                        ✓ Autorizar <span class="badge-info-senha">123456</span>
                    </button>
                    <button class="btn-chamado-recusar" onclick="adminResolverChamadoReset('${c.email}', false)">
                        ✕ Recusar
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function adminResolverChamadoReset(email, aprovar) {
    if (!supabaseClient) return;
    if (aprovar) {
        await supabaseClient
            .from('usuarios')
            .update({ senha: "123456" })
            .eq('email', email)
            .eq('tipo', 'fornecedor');
        
        alert(`Senha resetada para o padrão comercial: 123456`);
    }

    await supabaseClient.from('chamados_reset').delete().eq('email', email);
    atualizarPainelAtivo();
}

// ==========================================
// AUTENTICAÇÃO E CADASTRO
// ==========================================
async function registrarFornecedor(event) {
    event.preventDefault();
    if (!supabaseClient) return;
    const nome = document.getElementById('cad-fornecedor-nome').value;
    const email = document.getElementById('cad-fornecedor-email').value;
    const senha = document.getElementById('cad-fornecedor-senha').value;
    
    const { error } = await supabaseClient
        .from('usuarios')
        .insert([{ nome, email, senha, tipo: "fornecedor" }]);

    if (error) { 
        alert("Erro ao cadastrar: E-mail pode já estar em uso."); 
        return; 
    }
    
    alert("Fornecedor cadastrado com sucesso!"); 
    mudarPainel('login-fornecedor');
}

async function autenticarUsuario(event, tipoEsperado) {
    event.preventDefault();
    if (!supabaseClient) return;
    const email = document.getElementById(`login-${tipoEsperado}-email`).value;
    const senha = document.getElementById(`login-${tipoEsperado}-senha`).value;
    
    const { data: usuario } = await supabaseClient
        .from('usuarios')
        .select('*')
        .eq('email', email)
        .eq('senha', senha)
        .eq('tipo', tipoEsperado)
        .maybeSingle();

    if (usuario) {
        localStorage.setItem('sessao_ativa', JSON.stringify(usuario));
        mudarPainel(tipoEsperado);
    } else { 
        alert("Credenciais incorretas."); 
    }
}

// CORRIGIDO: Nome da função ajustado para bater com o onclick do HTML
function efetuarLogout() { 
    voltarInicio(); 
}

// ==========================================
// OPERAÇÕES DO ADMIN
// ==========================================
async function adminCriarDemandaCompra(event) {
    event.preventDefault();
    if (!supabaseClient) return;
    const produto = document.getElementById('adm-demanda-produto').value;
    const quantidade = parseFloat(document.getElementById('adm-demanda-qtd').value);
    const unidad = document.getElementById('adm-demanda-unidade').value;
    const precoMaximo = parseFloat(document.getElementById('adm-demanda-preco').value);

    await supabaseClient.from('demandas_compra').insert([{
        produto, quantidade, unidade: unidad, preco_maximo: precoMaximo, status: "aberto"
    }]);
    
    document.getElementById('adm-demanda-produto').value = '';
    document.getElementById('adm-demanda-qtd').value = '';
    document.getElementById('adm-demanda-preco').value = '';
    
    dispararAlertaAdmin("Lista de compras updated!");
    atualizarPainelAtivo();
}

async function renderizarDemandasAdmin() {
    const tbody = document.getElementById('tabela-demandas-admin-corpo');
    if (!tbody || !supabaseClient) return;
    
    const { data: demandas } = await supabaseClient
        .from('demandas_compra')
        .select('*')
        .eq('status', 'aberto')
        .order('id', { ascending: false });

    tbody.innerHTML = '';
    
    if (demandas) {
        demandas.forEach(d => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>#${d.id}</strong></td>
                <td>${d.produto}</td>
                <td>${d.quantidade} ${d.unidade}</td>
                <td>R$ ${parseFloat(d.preco_maximo).toFixed(2)}</td>
                <td style="text-align:center;"><button class="btn-mini-excluir" onclick="adminRemoverDemanda(${d.id})">Remover</button></td>
            `;
            tbody.appendChild(tr);
        });
    }
}

async function adminRemoverDemanda(id) {
    if (!supabaseClient) return;
    await supabaseClient.from('demandas_compra').delete().eq('id', id);
    atualizarPainelAtivo();
}

async function renderizarOfertasNoAdmin() {
    const tbody = document.getElementById('tabela-ofertas-admin-corpo');
    if (!tbody || !supabaseClient) return;

    const { data: ofertas } = await supabaseClient
        .from('ofertas_produtos')
        .select('*')
        .order('id', { ascending: false });

    tbody.innerHTML = '';

    if (ofertas) {
        ofertas.forEach(o => {
            const tr = document.createElement('tr');
            let acoesHtml = `
                <div style="display: flex; gap: 8px; justify-content: center; align-items: center;">
                    <span style="font-weight:bold; color:#718096; text-transform:uppercase; margin-right: 5px;">${o.status}</span>
                    <button class="btn-mini-excluir" style="padding: 3px 8px; font-size: 0.8rem;" onclick="adminExcluirOfertaPermanente(${o.id})">🗑️ Deletar</button>
                </div>
            `;
            
            if (o.status === 'pendente') {
                acoesHtml = `
                    <div style="display: flex; gap: 4px; justify-content: center;">
                        <button class="btn-mini-excluir" style="background:#2e7d32; color: white;" onclick="adminDecidirOferta(${o.id}, 'aceita')">✓ Aceitar</button>
                        <button class="btn-mini-excluir" style="background:#e53e3e; color: white;" onclick="adminDecidirOferta(${o.id}, 'recusada')">✕ Recusar</button>
                        <button class="btn-mini-excluir" onclick="adminExcluirOfertaPermanente(${o.id})">🗑️ Deletar</button>
                    </div>
                `;
            }
            
            tr.innerHTML = `
                <td><strong>${o.fornecedor_nome}</strong></td>
                <td>${o.produto}</td>
                <td>${o.quantidade} ${o.unidade}</td>
                <td>R$ ${parseFloat(o.preco_unitario).toFixed(2)}</td>
                <td><mark>R$ ${parseFloat(o.valor_total).toFixed(2)}</mark></td>
                <td style="text-align:center;">${acoesHtml}</td>
            `;
            tbody.appendChild(tr);
        });
    }
}

async function adminExcluirOfertaPermanente(id) {
    if (!supabaseClient) return;
    const idNumerico = parseInt(id, 10);
    if (isNaN(idNumerico)) return;

    if (confirm("Tem certeza que deseja deletar permanentemente esta oferta do banco de dados?")) {
        await supabaseClient.from('ofertas_produtos').delete().eq('id', idNumerico);
        atualizarPainelAtivo();
    }
}

async function adminDecidirOferta(id, decisao) {
    if (!supabaseClient) return;
    const { data: oferta } = await supabaseClient.from('ofertas_produtos').select('*').eq('id', id).single();
    if (!oferta) return;

    await supabaseClient.from('ofertas_produtos').update({ status: decisao }).eq('id', id);

    if (decisao === 'aceita') {
        const { data: estoqueItem } = await supabaseClient.from('estoque_admin').select('*').ilike('produto', oferta.produto).maybeSingle();
        
        if (estoqueItem) {
            const qtdAntiga = parseFloat(estoqueItem.quantidade);
            const custoAntigo = parseFloat(estoqueItem.custo_unitario);
            const novaQtd = qtdAntiga + parseFloat(oferta.quantidade);
            const novoCusto = ((qtdAntiga * custoAntigo) + (parseFloat(oferta.quantidade) * parseFloat(oferta.preco_unitario))) / novaQtd;
            
            await supabaseClient.from('estoque_admin').update({
                quantidade: novaQtd,
                custo_unitario: novoCusto
            }).eq('id', estoqueItem.id);
        } else {
            await supabaseClient.from('estoque_admin').insert([{
                produto: oferta.produto,
                quantidade: oferta.quantidade,
                unidade: oferta.unidade,
                custo_unitario: oferta.preco_unitario
            }]);
        }
        await registrarMovimentacao("ENTRADA COMPRA", oferta.produto, oferta.quantidade, oferta.unidade, oferta.preco_unitario, `Forn: ${oferta.fornecedor_nome}`);
        dispararAlertaAdmin(`Lote de ${oferta.produto} integrado ao estoque!`);
    } else {
        await registrarMovimentacao("OFERTA RECUSADA", oferta.produto, oferta.quantidade, oferta.unidade, oferta.preco_unitario, `Forn: ${oferta.fornecedor_nome}`);
    }
    atualizarPainelAtivo();
}

async function renderizarEstoqueAdmin() {
    const tbody = document.getElementById('tabela-estoque-admin-corpo');
    if (!tbody || !supabaseClient) return;

    const { data: estoque } = await supabaseClient.from('estoque_admin').select('*').order('produto', { ascending: true });
    tbody.innerHTML = '';

    if (estoque) {
        estoque.forEach(e => {
            const capital = e.quantidade * e.custo_unitario;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${e.produto}</strong></td>
                <td>${e.quantidade}</td>
                <td>${e.unidade}</td>
                <td>R$ ${parseFloat(e.custo_unitario).toFixed(2)}</td>
                <td><strong>R$ ${capital.toFixed(2)}</strong></td>
            `;
            tbody.appendChild(tr);
        });
    }
}

async function renderizarAuditoriaAdmin() {
    const tbody = document.getElementById('tabela-movimentacoes-corpo');
    if (!tbody || !supabaseClient) return;

    const { data: logs } = await supabaseClient.from('movimentacoes').select('*').order('criado_em', { ascending: false });
    tbody.innerHTML = '';

    if (logs) {
        logs.forEach(l => {
            const dataFormatada = new Date(l.criado_em).toLocaleString('pt-BR');
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-size:0.85rem; color:#666;">${dataFormatada}</td>
                <td>${l.tipo}</td>
                <td><strong>${l.produto}</strong></td>
                <td>${l.quantidade} ${l.unidade}</td>
                <td>R$ ${parseFloat(l.custo_unitario).toFixed(2)}</td>
                <td style="font-size:0.9rem;">${l.origem_destino}</td>
                <td style="text-align:center;"><button class="btn-mini-excluir" onclick="adminRemoverLogItem(${l.id})">❌</button></td>
            `;
            tbody.appendChild(tr);
        });
    }
}

async function adminRemoverLogItem(id) {
    if (!supabaseClient) return;
    const idNumerico = parseInt(id, 10);
    if (isNaN(idNumerico)) return;

    if (confirm("Deseja deletar permanentemente este log da auditoria?")) {
        await supabaseClient.from('movimentacoes').delete().eq('id', idNumerico);
        atualizarPainelAtivo();
    }
}

async function renderizarFornecedoresAdmin() {
    const tbody = document.getElementById('tabela-fornecedores-admin-corpo');
    if (!tbody || !supabaseClient) return;

    const { data: fornecedores } = await supabaseClient.from('usuarios').select('*').eq('tipo', 'fornecedor').order('nome', { ascending: true });
    tbody.innerHTML = '';

    if (!fornecedores || fornecedores.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#666;">Nenhum produtor cadastrado.</td></tr>`;
        return;
    }

    fornecedores.forEach(f => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${f.nome}</strong></td>
            <td>${f.email}</td>
            <td style="text-align:center;">
                <button class="btn-mini-excluir" style="background:#f39c12; color:white; margin-right:5px;" onclick="adminResetarSenhaFornecedor('${f.email}')">🔑 Resetar</button>
                <button class="btn-mini-excluir" onclick="adminExcluirFornecedor('${f.email}')">🗑️ Excluir</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function adminResetarSenhaFornecedor(email) {
    if (!supabaseClient) return;
    await supabaseClient.from('usuarios').update({ senha: "123456" }).eq('email', email).eq('tipo', 'fornecedor');
    alert(`A senha do produtor foi alterada para: 123456`);
    atualizarPainelAtivo();
}

async function adminExcluirFornecedor(email) {
    if (!supabaseClient) return;
    if (confirm(`Remover permanentemente o fornecedor ${email}?`)) {
        await supabaseClient.from('usuarios').delete().eq('email', email).eq('tipo', 'fornecedor');
        alert("Fornecedor excluído.");
        atualizarPainelAtivo();
    }
}

// ==========================================
// FUNÇÕES DO FORNECEDOR
// ==========================================
async function fornecedorAlterarSenha() {
    if (!supabaseClient) return;
    const sessao = obterSessaoAtiva();
    if (!sessao) return;

    const { data: usuario } = await supabaseClient.from('usuarios').select('senha').eq('id', sessao.id).single();

    const textSenhaAtual = prompt("Digite sua senha ATUAL:");
    if (textSenhaAtual !== usuario.senha) { alert("Senha incorreta."); return; }

    const novaSenha = prompt("Digite a sua NOVA senha (mín. 6 caracteres):");
    if (!novaSenha || novaSenha.trim().length < 6) { alert("Senha inválida."); return; }

    await supabaseClient.from('usuarios').update({ senha: novaSenha }).eq('id', sessao.id);
    alert("Senha alterada com sucesso!");
    atualizarPainelAtivo();
}

async function fornecedorExcluirConta() {
    if (!supabaseClient) return;
    const sessao = obterSessaoAtiva();
    if (!sessao || !confirm("Deseja realmente excluir a sua conta do sistema?")) return;

    await supabaseClient.from('usuarios').delete().eq('id', sessao.id);
    alert("Conta removida.");
    voltarInicio();
}

async function renderizarOfertasFornecedor() {
    const tbody = document.getElementById('tabela-demandas-fornecedor-corpo');
    if (tbody && supabaseClient) {
        const { data: demandas } = await supabaseClient.from('demandas_compra').select('*').eq('status', 'aberto').order('id', { ascending: false });
        tbody.innerHTML = '';
        if (demandas) {
            demandas.forEach(d => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>#${d.id}</td>
                    <td><strong>${d.produto}</strong></td>
                    <td>${d.quantidade} ${d.unidade}</td>
                    <td>R$ ${parseFloat(d.preco_maximo).toFixed(2)}</td>
                    <td><button class="btn-enviar" style="padding:4px 10px; font-size:0.85rem;" onclick="fornecedorSelecionarDemanda('${d.produto}', '${d.unidade}', ${d.preco_maximo})">Vender</button></td>
                `;
                tbody.appendChild(tr);
            });
        }
    }

    const sessao = obterSessaoAtiva();
    if (!sessao) return;
    
    const tbodyHist = document.getElementById('tabela-historico-ofertas-fornecedor');
    if (tbodyHist && supabaseClient) {
        const { data: minhasOfertas } = await supabaseClient.from('ofertas_produtos').select('*').eq('usuario_id', sessao.id).order('criado_em', { ascending: false });
        tbodyHist.innerHTML = '';
        if (minhasOfertas) {
            minhasOfertas.forEach(o => {
                const dataFormatada = new Date(o.criado_em).toLocaleString('pt-BR');
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="font-size:0.85rem; color:#777;">${dataFormatada}</td>
                    <td><strong>${o.produto}</strong></td>
                    <td>${o.quantidade} ${o.unidade}</td>
                    <td>R$ ${parseFloat(o.preco_unitario).toFixed(2)}</td>
                    <td>R$ ${parseFloat(o.valor_total).toFixed(2)}</td>
                    <td><span style="font-weight:bold; text-transform:uppercase;">${o.status}</span></td>
                    <td style="text-align:center;">
                        <button class="btn-mini-excluir" onclick="fornecedorDeletarProposta(${o.id})">❌ Excluir</button>
                    </td>
                `;
                tbodyHist.appendChild(tr);
            });
        }
    }
}

async function fornecedorDeletarProposta(id) {
    if (!supabaseClient) return;
    const idNumerico = parseInt(id, 10);
    if (isNaN(idNumerico)) return;

    if (confirm("Tem certeza que deseja remover esta proposta enviada?")) {
        await supabaseClient.from('ofertas_produtos').delete().eq('id', idNumerico);
        atualizarPainelAtivo();
    }
}

function fornecedorSelecionarDemanda(produto, unidade, precoMaximo) {
    document.getElementById('forn-oferta-produto').value = produto;
    document.getElementById('forn-oferta-preco').value = precoMaximo;
    document.getElementById('forn-oferta-qtd').value = '';
    document.getElementById('forn-total-calculado').innerText = 'R$ 0,00';
    
    const selectUnidade = document.getElementById('forn-oferta-unidade');
    if (selectUnidade) {
        const uNormalizada = String(unidade).toUpperCase().trim();
        if (uNormalizada === 'KG' || uNormalizada === 'UN' || uNormalizada === 'CX') {
            selectUnidade.value = uNormalizada;
        } else {
            selectUnidade.value = 'KG';
        }
    }
}

function calcularTotalFornecedor() {
    const qtd = parseFloat(document.getElementById('forn-oferta-qtd').value) || 0;
    const preco = parseFloat(document.getElementById('forn-oferta-preco').value) || 0;
    document.getElementById('forn-total-calculado').innerText = `R$ ${(qtd * preco).toFixed(2)}`;
}

async function fornecedorEnviarOferta(event) {
    event.preventDefault();
    if (!supabaseClient) return;
    
    const sessao = obterSessaoAtiva();
    
    if (!sessao || sessao.tipo !== 'fornecedor') {
        alert("Erro de autenticação técnica: Apenas produtores logados podem submeter ofertas. O sistema vai reiniciar para sua segurança.");
        voltarInicio();
        return;
    }

    const produto = document.getElementById('forn-oferta-produto').value;
    const quantidade = parseFloat(document.getElementById('forn-oferta-qtd').value);
    const unidade = document.getElementById('forn-oferta-unidade').value;
    const precoUnitario = parseFloat(document.getElementById('forn-oferta-preco').value);

    // CORRIGIDO: Modificado "quantity" para "quantidade" para evitar erro de referência
    const { error } = await supabaseClient.from('ofertas_produtos').insert([{
        usuario_id: sessao.id,
        fornecedor_nome: sessao.nome,
        fornecedor_email: sessao.email,
        produto, 
        quantidade, 
        unidade, 
        preco_unitario: precoUnitario,
        valor_total: quantidade * precoUnitario,
        status: "pendente"
    }]);

    if (error) {
        console.error("Erro ao enviar proposta:", error.message);
        alert("Não foi possível processar a sua oferta.");
        return;
    }
    
    document.getElementById('forn-oferta-produto').value = '';
    document.getElementById('forn-oferta-qtd').value = '';
    document.getElementById('forn-oferta-preco').value = '';
    document.getElementById('forn-oferta-unidade').selectedIndex = 0;
    document.getElementById('forn-total-calculado').innerText = 'R$ 0,00';

    const box = document.getElementById('alerta-sucesso-oferta');
    if (box) {
        box.style.display = 'block';
        setTimeout(() => { box.style.display = 'none'; }, 4000);
    }

    atualizarPainelAtivo();
}

async function renderizerListaPedidosParaFornecedor() {
    const sessao = obterSessaoAtiva();
    if (!sessao || !supabaseClient) return;
    
    const container = document.getElementById('grid-pedidos-fornecedor-corpo');
    if (!container) return;

    const { data: aprovados } = await supabaseClient
        .from('ofertas_produtos')
        .select('*')
        .eq('usuario_id', sessao.id)
        .eq('status', 'aceita')
        .order('id', { ascending: false });

    container.innerHTML = '';

    if (!aprovados || aprovados.length === 0) {
        container.innerHTML = `<p style="grid-column: 1/-1; color:#718096; text-align:center; padding: 20px; background:#fff; border-radius:6px;">Nenhuma ordem logística ativa.</p>`;
        return;
    }

    aprovados.forEach(p => {
        const div = document.createElement('div');
        div.className = 'card-confirmacao';
        div.innerHTML = `
            <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #ddd; padding-bottom:8px; margin-bottom:10px;">
                <span style="font-size:0.8rem; color:#666;">Doc Ref: <strong>#LOG${p.id}</strong></span>
                <span style="color:#10b981; font-weight:bold; font-size:0.8rem;">🚚 Pronto p/ Embarque</span>
            </div>
            <h4 style="font-size:1.1rem; color:#2d3748; margin-bottom:5px;">${p.produto}</h4>
            <p style="margin:2px 0;">Volume: <strong>${p.quantidade} ${p.unidade}</strong></p>
            <p style="margin:2px 0;">Faturamento: <strong style="color:#059669;">R$ ${parseFloat(p.valor_total).toFixed(2)}</strong></p>
        `;
        container.appendChild(div);
    });
}

async function adminZerarEstoque() {
    if (!supabaseClient) return;
    if (confirm("Deseja limpar o inventário físico?")) {
        await supabaseClient.from('estoque_admin').delete().neq('id', 0);
        atualizarPainelAtivo();
    }
}

async function adminLimparAuditoria() {
    if (!supabaseClient) return;
    if (confirm("Limpar logs de auditoria?")) {
        await supabaseClient.from('movimentacoes').delete().neq('id', 0);
        atualizarPainelAtivo();
    }
}

// ==========================================
// ESTRUTURA DE NAVEGAÇÃO DE TELAS
// ==========================================
function mudarPainel(tipoUsuario) {
    document.getElementById('tela-inicial').classList.add('escondido');
    document.getElementById('painel-login-fornecedor').classList.add('escondido');
    document.getElementById('painel-login-admin').classList.add('escondido');
    document.getElementById('painel-cadastro-fornecedor').classList.add('escondido');
    
    if (tipoUsuario === 'login-fornecedor') document.getElementById('painel-login-fornecedor').classList.remove('escondido');
    if (tipoUsuario === 'login-admin') document.getElementById('painel-login-admin').classList.remove('escondido');
    if (tipoUsuario === 'cadastro-fornecedor') document.getElementById('painel-cadastro-fornecedor').classList.remove('escondido');
    
    if (tipoUsuario === 'fornecedor') {
        const sessao = obterSessaoAtiva();
        document.getElementById('nome-fornecedor-logado').innerText = sessao.nome;
        document.getElementById('painel-fornecedor').classList.remove('escondido');
        alternarAbaFornecedor('ofertar');
    }
    if (tipoUsuario === 'admin') {
        document.getElementById('painel-admin').classList.remove('escondido');
        alternarAbaAdmin('ofertas');
    }
}

// LOGOUT LIMPO E SEGURO CONTRA CACHE EM MEMÓRIA
function voltarInicio() {
    localStorage.removeItem('sessao_ativa');
    
    document.getElementById('painel-fornecedor').classList.add('escondido');
    document.getElementById('painel-admin').classList.add('escondido');
    document.getElementById('painel-login-fornecedor').classList.add('escondido');
    document.getElementById('painel-login-admin').classList.add('escondido');
    document.getElementById('painel-cadastro-fornecedor').classList.add('escondido');
    document.getElementById('tela-inicial').classList.remove('escondido');
    
    // Zera os caches remanescentes da aba limpando variáveis do escopo e redirecionando
    window.location.reload();
}

function dispararAlertaAdmin(msg) {
    const box = document.getElementById('alerta-sucesso-admin');
    if (!box) return;
    box.innerText = msg;
    box.style.display = 'block';
    setTimeout(() => { box.style.display = 'none'; }, 4000);
}

function alternarAbaAdmin(abaAlvo) {
    document.querySelectorAll('.aba-conteudo').forEach(el => el.classList.add('escondido'));
    document.querySelectorAll('#painel-admin .admin-tabs .tab-btn').forEach(el => el.classList.remove('ativo'));
    
    document.getElementById(`conteudo-admin-${abaAlvo}`).classList.remove('escondido');
    document.getElementById(`btn-tab-adm-${abaAlvo}`).classList.add('ativo');
    atualizarPainelAtivo();
}

function alternarAbaFornecedor(abaAlvo) {
    document.querySelectorAll('.aba-conteudo-forn').forEach(el => el.classList.add('escondido'));
    document.querySelectorAll('#painel-fornecedor .admin-tabs .tab-btn').forEach(el => el.classList.remove('ativo'));
    
    document.getElementById(`conteudo-forn-${abaAlvo}`).classList.remove('escondido');
    document.getElementById(`btn-tab-forn-${abaAlvo}`).classList.add('ativo');
    atualizarPainelAtivo();
}