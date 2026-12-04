import type { DataService } from '../../core/data-service.ts';
import type { Lancamento } from '../../core/schema.ts';
import type { ToastType } from '../../shared/components/ToastViewport.tsx';
import { detectarAlertasTetoAposMudanca } from './orcamento-domain.ts';

export async function notificarAlertasTeto({
  data,
  meses,
  antesLancamentos,
  showToast,
}: {
  data: DataService;
  meses: string | Iterable<string>;
  antesLancamentos: readonly Lancamento[];
  showToast: (msg: string, type?: ToastType) => void;
}): Promise<void> {
  const listaMeses = typeof meses === 'string' ? [meses] : [...meses];
  if (listaMeses.length === 0) return;

  const depoisSnap = await data.getAllSnapshot();
  for (const mes of listaMeses) {
    const alertas = detectarAlertasTetoAposMudanca({
      mes,
      antesLancamentos,
      depoisLancamentos: depoisSnap.Lancamentos,
      tetos: depoisSnap.Orcamento,
    });
    for (const alerta of alertas) {
      showToast(alerta.mensagem, alerta.severity);
    }
  }
}
