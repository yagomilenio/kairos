// Logotipo de Kairos: la "k" es la K de velas del favicon (index.html), en negro. Si cambia la forma, cambiar las dos.
export function Logo() {
  return (
    <div className="brand" role="img" aria-label="Kairos">
      <svg viewBox="7.5 6.5 19.5 19" aria-hidden="true">
        <path d="M10 5V27" stroke="#111" strokeWidth="1.5" />
        <path d="M10 6.5V25.5" stroke="#111" strokeWidth="5" />
        <path d="M16 15L25 6" stroke="#111" strokeWidth="1.5" />
        <path d="M16 15L23.8 7.2" stroke="#111" strokeWidth="5" />
        <path d="M16 17L25 26" stroke="#111" strokeWidth="1.5" />
        <path d="M16 17L23.8 24.8" stroke="#111" strokeWidth="5" />
      </svg>
      <span aria-hidden="true">airos</span>
    </div>
  );
}
