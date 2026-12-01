# Finanças Pessoais

Controle financeiro pessoal contínuo baseado em uma planilha privada no Google Sheets por usuário, cobrindo fluxo de caixa mensal, recorrentes, orçamento por teto e evolução patrimonial.

## Fluxo de Caixa

**Lançamento**:
Um registro individual de entrada ou saída financeira associado a uma data, nunca agrupado fisicamente por mês na planilha.
_Avoid_: Transação, movimento, item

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
A classificação detalhada configurável pelo usuário dentro de um **Grupo** (para saídas) ou como **Subcategoria de Entrada** (para entradas). Um item desativado desaparece dos formulários mas permanece válido em **Lançamentos** históricos.
_Avoid_: Tag, etiqueta

**Subcategoria de Entrada**:
A origem configurável de um **Lançamento** de entrada (ex.: Salário, Clientes, Investimentos, Bonificações, Pensão, Auxílio).
_Avoid_: Fonte de renda, categoria de receita

**Cartão**:
Um cartão de crédito ou débito cadastrado pelo usuário com nome, cor identificadora e dia de fechamento opcional.
_Avoid_: Bandeira, plástico

**Alvo por Grupo**:
O valor em reais esperado para cada **Grupo** no mês, calculado como a porcentagem-alvo do **Grupo** aplicada sobre o total de entradas do mês (realizadas + previstas). Quando uma entrada `previsto` é apurada como `realizado`, seu valor real substitui o estimado sem duplicar a base.
_Avoid_: Meta de gasto, limite do grupo

## Recorrência e Planejamento

**Recorrente**:
Uma regra de repetição mensal que gera **Lançamentos** `previsto` sob demanda (sem duplicar pela chave `recorrencia_id + mês`) e alimenta a **Projeção Futura**. Pode ser `permanente` (sem data de fim) ou `temporaria` (parcelamento/dívida com total de parcelas e saldo restante), e opcionalmente marcada como `valor_variavel`.
_Avoid_: Assinatura, conta fixa, parcela

**Projeção Futura**:
A visão antecipada de compromissos em meses futuros (no Dashboard, na navegação por mês futuro e na visão anual), combinando **Recorrentes** ativas (`permanente` e `temporaria`) com **Lançamentos** pontuais já cadastrados como `previsto`.
_Avoid_: Previsão de fatura, extrato futuro

**Orçamento (Teto)**:
Um limite máximo mensal em reais definido para um **Grupo** ou uma **Categoria** em um mês específico (`AAAA-MM`), usado para comparar previsto × realizado e disparar alertas de proximidade ou estouro.
_Avoid_: Alvo percentual, cota

## Patrimônio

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
Um objetivo financeiro de longo prazo com nome, valor-alvo, prazo e `valor_atual` atualizado manualmente pelo usuário.
_Avoid_: Grupo Metas, objetivo de orçamento
