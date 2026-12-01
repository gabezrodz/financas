# Patrimônio e Metas guiados por snapshots manuais

O patrimônio total por conta é calculado exclusivamente a partir do registro manual mais recente na aba `Saldos` (ou `saldo_inicial` da aba `Contas` quando ainda não houver snapshot), e o `valor_atual` de cada meta na aba `Metas` é atualizado manualmente pelo usuário. O campo `conta_id` em `Lancamentos` permanece opcional apenas para referência e filtragem, sem somar ou subtrair automaticamente do patrimônio.

## Considered Options

- **Calcular saldo da conta somando lançamentos ao `saldo_inicial`**: rejeitado porque investimentos têm rendimentos, aportes fracionados e variações de mercado que não aparecem como entradas/saídas comuns, gerando divergência constante com o saldo real.

## Consequences

- O fluxo de caixa (`Lancamentos`) e a evolução patrimonial (`Contas`/`Saldos`/`Metas`) permanecem desacoplados e sempre refletem o valor real informado pelo usuário.
