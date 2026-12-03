import { Icon } from './Icon.tsx';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  pageSizeOptions?: readonly number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}

export function PaginationBar({
  page,
  pageSize,
  totalItems,
  pageSizeOptions = [10, 20, 50],
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  if (totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <nav className="pagination-bar" aria-label="Paginação">
      <div className="pagination-meta">
        <span className="muted small num">
          Mostrando <strong>{start}–{end}</strong> de <strong>{totalItems}</strong>
        </span>
        {onPageSizeChange ? (
          <select
            className="pagination-size"
            aria-label="Itens por página"
            value={String(pageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value) || pageSizeOptions[0])}
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={String(opt)}>
                {opt} / pág
              </option>
            ))}
          </select>
        ) : null}
      </div>

      <div className="pagination-controls">
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage <= 1}
          aria-label="Página anterior"
          onClick={() => onPageChange(safePage - 1)}
        >
          <Icon name="left" size={15} />
          Anterior
        </button>
        <span className="pagination-indicator num" aria-live="polite">
          Página {safePage} de {totalPages}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage >= totalPages}
          aria-label="Próxima página"
          onClick={() => onPageChange(safePage + 1)}
        >
          Próxima
          <Icon name="right" size={15} />
        </button>
      </div>
    </nav>
  );
}
