# Recorrentes geradas sob demanda com status dispensado na aba Lancamentos

Ao cadastrar um gasto recorrente ou parcelado (`permanente` ou `temporaria`), o app grava a regra na aba `Recorrentes` (com o valor digitado representando cada parcela) e gera apenas o lançamento do mês inicial em `Lancamentos`. Meses seguintes são materializados sob demanda ao abrir o mês (idempotência por `recorrencia_id + mês`), enquanto a projeção futura e a visão anual projetam compromissos futuros diretamente a partir de `Recorrentes`. Editar ou desativar uma recorrente nunca altera lançamentos já `realizado`, e excluir um lançamento `previsto` gerado por recorrente marca o registro com `status = "dispensado"` para impedir regeneração automática sem criar uma aba adicional.

## Considered Options

- **Gravar todas as N parcelas de uma vez em `Lancamentos`**: rejeitado para evitar poluir a aba `Lancamentos` com linhas futuras que precisariam ser reescritas em lote a cada edição ou cancelamento.
- **Criar uma aba extra `RecorrentesDispensadas`**: rejeitado para preservar exatamente o contrato de 9 abas definido no escopo.

## Consequences

- Todos os cálculos e listagens de `Lancamentos` devem filtrar fora registros com `status === "dispensado"`.
- A geração de previstos consulta inclusive registros `dispensado` ao verificar a chave `recorrencia_id + mês`.
