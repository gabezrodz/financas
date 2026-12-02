export function SkeletonView() {
  return (
    <div className="skel-wrap" role="status" aria-label="Carregando dados">
      <div className="skel-band">
        <div className="skel-cell">
          <span className="skel-line sm" />
          <span className="skel-line lg" />
        </div>
        <div className="skel-cell">
          <span className="skel-line sm" />
          <span className="skel-line lg" />
        </div>
        <div className="skel-cell">
          <span className="skel-line sm" />
          <span className="skel-line lg" />
        </div>
        <div className="skel-cell">
          <span className="skel-line sm" />
          <span className="skel-line lg" />
        </div>
      </div>
      <div className="split">
        <div className="skel-panel">
          <span className="skel-line md" />
          <span className="skel-line full" />
          <span className="skel-line full" />
          <span className="skel-line lg" />
        </div>
        <div className="skel-panel">
          <span className="skel-line md" />
          <span className="skel-line full" />
          <span className="skel-line full" />
          <span className="skel-line lg" />
        </div>
      </div>
    </div>
  );
}
