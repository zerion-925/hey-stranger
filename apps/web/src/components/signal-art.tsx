export function SignalArt() {
  return (
    <div aria-hidden="true" className="signal-art">
      <div className="dial">
        <svg aria-hidden="true" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            fill="none"
            pathLength="120"
            r="49"
            stroke="currentColor"
            strokeDasharray="0.09 0.91"
            strokeWidth="2"
          />
        </svg>
        <i />
        <i />
        <i />
        <i />
      </div>
      <img
        alt=""
        className="silver"
        height="600"
        src="/silver.webp"
        width="675"
      />
      <img
        alt=""
        className="coral"
        height="600"
        src="/coral.webp"
        width="675"
      />
    </div>
  );
}
