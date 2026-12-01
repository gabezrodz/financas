# Finanças Pessoais

Controle financeiro pessoal contínuo baseado em uma planilha privada no Google Sheets por usuário, cobrindo fluxo de caixa mensal, recorrentes, orçamento por teto, liberdade financeira, gráficos analíticos, conquistas e evolução patrimonial.

## Acesso e Dados

**Modo de Teste**:
Sessão local sem autenticação Google, populada com dados de exemplo e persistida apenas no aparelho (`LocalAdapter`). Nenhuma requisição é enviada às APIs do Google; ao conectar uma conta Google, os dados de teste são descartados.
_Avoid_: Conta demo, modo convidado

## Fluxo de Caixa

**Lançamento**:
Um registro individual de entrada ou saída financeira associado a uma data, nunca agrupado fisicamente por mês na planilha.
_Avoid_: Transação, movimento, item

**Lançamento em Lote**:
Criação simultânea de 1 a 50 **Lançamentos** em um único formulário, com opção de pré-preenchimento a partir de uma linha-modelo (com override individual por linha) e gravação atômica em uma única chamada à API do Sheets.
_Avoid_: Importação em massa, planilha inline

**Status do Lançamento**:
O estado de efetivação de um **Lançamento**: `previsto` (ainda não efetivado), `realizado` (efetivado com valor final) ou `dispensado` (previsto de uma **Recorrente** excluído pelo usuário naquele mês para impedir regeneração automática).
_Avoid_: Pendente, pago, cancelado

**Forma de Pagamento**:
O meio pelo qual uma saída foi realizada: `cartao` (vinculado a um **Cartão** cadastrado) ou `pix_dinheiro`. Em compras no cartão, a data do **Lançamento** é sempre a data da compra, nunca a data de vencimento da fatura.
_Avoid_: Método, meio de pagamento

**Grupo**:
Uma das seis macrocategorias imutáveis de saída que dividem o orçamento mensal em porcentagens que somam 100%: Custo fixo, Liberdade financeira, Metas, Conforto, Lazer e Conhecimento.
_Avoid_: Categoria principal, bucket, pote

**Categoria**:
A classificação detalhada configurável pelo usuário dentro de um **Grupo** (para saídas) ou como **Subcategoria de Entrada** (para entradas). Um item desativado desaparece dos formulários mas permanece válido em **Lançamentos** históricos. Categorias do **Grupo** `Liberdade financeira` possuem também um **Tipo de Investimento** e podem ser marcadas como obrigatórias (não excluíveis nem renomeáveis, como a **Reserva de Emergência**).
_Avoid_: Tag, etiqueta

**Subcategoria de Entrada**:
A origem configurável de um **Lançamento** de entrada (ex.: Salário, Clientes, Investimentos, Bonificações, Pensão, Auxílio). Resgates de investimento entram aqui em `Investimentos` sem abater o total aportado histórico.
_Avoid_: Fonte de renda, categoria de receita

**Cartão**:
Um cartão de crédito ou débito cadastrado pelo usuário com nome, cor identificadora e dia de fechamento opcional.
_Avoid_: Bandeira, plástico

**Alvo por Grupo**:
O valor em reais esperado para cada **Grupo** no mês, calculado como a porcentagem-alvo do **Grupo** aplicada sobre o total de entradas do mês (realizadas + previstas). Quando uma entrada `previsto` é apurada como `realizado`, seu valor real substitui o estimado sem duplicar a base.
_Avoid_: Meta de gasto, limite do grupo

## Recorrência, Avisos e Planejamento

**Recorrente**:
Uma regra de repetição mensal que gera **Lançamentos** `previsto` sob demanda (sem duplicar pela chave `recorrencia_id + mês`) e alimenta a **Projeção Futura**. Pode ser `permanente` (sem data de fim) ou `temporaria` (parcelamento/dívida com total de parcelas e saldo restante), e opcionalmente marcada como `valor_variavel`.
_Avoid_: Assinatura, conta fixa, parcela

**Projeção Futura**:
A visão antecipada de compromissos em meses futuros (no Dashboard, na navegação por mês futuro e na visão anual), combinando **Recorrentes** ativas (`permanente` e `temporaria`) com **Lançamentos** pontuais já cadastrados como `previsto`.
_Avoid_: Previsão de fatura, extrato futuro

**Orçamento (Teto)**:
Um limite máximo mensal em reais definido para um **Grupo** ou uma **Categoria** em um mês específico (`AAAA-MM`), usado para comparar previsto × realizado e disparar alertas de proximidade ou estouro.
_Avoid_: Alvo percentual, cota

**Aviso**:
Notificação contextual exibida no topo do Dashboard para itens que exigem ação ou comemoração: **Lançamento** `previsto` atrasado, `previsto` de hoje, `previsto` de hoje já confirmado ou **Conquista** nova. Dispensar um **Aviso** oculta-o entre dispositivos pela chave `ref_id + data` sem alterar o **Lançamento**; se o **Lançamento** for remarcado para outra data, a chave muda e o **Aviso** pode voltar.
_Avoid_: Notificação push, alerta de orçamento

## Liberdade Financeira, Patrimônio e Conquistas

**Tipo de Investimento**:
Classificação simplificada atribuída a cada **Categoria** do **Grupo** `Liberdade financeira`: `reserva`, `renda_fixa`, `renda_variavel`, `aposentadoria` ou `outros`. Não detalha papéis nem ativos individuais.
_Avoid_: Classe de ativo, ticker

**Valor de Investimento**:
Snapshot manual periódico (`ValoresInvestimento`) do valor atual de hoje de uma **Categoria** de investimento. O rendimento da **Categoria** é a diferença entre seu último **Valor de Investimento** e o total aportado (soma dos **Lançamentos** de saída naquela **Categoria**).
_Avoid_: Cotação, saldo bancário

**Reserva de Emergência**:
**Categoria** e **Meta** obrigatórias dentro de `Liberdade financeira`, não excluíveis nem renomeáveis, com faixa configurável (padrão: mínimo R$ 5.000, ideal R$ 10.000). Na tela Liberdade financeira aparece dentro do grupo; na alocação de investimentos da tela Gráficos aparece como fatia destacada separada.
_Avoid_: Fundo de reserva, poupança

**Conta**:
Um local onde o usuário mantém dinheiro ou ativos (`conta_corrente`, `investimento` ou `carteira`), com saldo inicial e data de referência. Pode ser arquivada (reativável) ou excluída definitivamente, sempre com motivo registrado no **Histórico de Conta**; excluir uma **Conta** com **Saldo** positivo exige digitação da frase `"confirmo a exclusão com valores"`.
_Avoid_: Banco, carteira digital

**Histórico de Conta**:
O registro cronológico imutável de arquivamentos, exclusões e reativações de uma **Conta**, contendo data/hora, ação, motivo informado, **Saldo** no momento e indicação de confirmação com valores.
_Avoid_: Log genérico, lixeira

**Saldo**:
Um registro manual periódico do valor total de uma **Conta** em uma data. O **Patrimônio** total é a soma do último **Saldo** de cada **Conta** ativa (ou seu `saldo_inicial` quando ainda não houver registro), independente dos **Lançamentos**.
_Avoid_: Extrato, posição calculada

**Meta**:
Um objetivo financeiro de valor-alvo gerenciado na tela Liberdade financeira. Pode estar vinculado a uma **Categoria** específica de investimento (progresso calculado pelo último **Valor de Investimento**), ao grupo `Liberdade financeira` inteiro (soma dos últimos valores do grupo) ou, para metas legadas v1 sem vínculo, ao `valor_atual` manual. Apenas a **Meta** da **Reserva de Emergência** é obrigatória.
_Avoid_: Grupo Metas, objetivo de orçamento

**Marco de Patrimônio**:
Valor-limite configurável de **Patrimônio** total (padrão: R$ 1.000 até R$ 1.000.000 e depois a cada R$ 1.000.000) cuja superação dispara uma **Conquista**.
_Avoid_: Meta patrimonial, nível

**Conquista**:
Registro permanente (aba `Conquistas`) de um **Marco de Patrimônio**, faixa da **Reserva de Emergência** (mínimo ou ideal) ou **Meta** alcançada. Cada conquista é comemorada uma única vez e sincroniza o estado `visto` entre dispositivos; se o valor recuar e voltar a subir, não dispara novamente.
_Avoid_: Medalha, troféu, badge
