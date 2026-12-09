export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-marca-950 p-12 text-white lg:flex">
        <div className="absolute -top-32 -right-32 size-[28rem] rounded-full bg-marca-700/30 blur-3xl" />
        <div className="absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-marca-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-white/10 text-lg font-bold">OX</div>
          <div><p className="font-bold tracking-wider">OPERIX</p><p className="text-xs tracking-[0.25em] text-marca-200">INVENTARIO</p></div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl leading-tight font-semibold">Gestión patrimonial, inventario físico y bodegas en una sola plataforma.</h1>
          <p className="mt-4 text-marca-100/80">Activos fijos, depreciación, préstamos, mantenciones, solicitudes y reportes con trazabilidad completa.</p>
        </div>
        <p className="relative text-xs text-marca-200/70">Acceso exclusivo para funcionarios autorizados. Todas las operaciones quedan registradas.</p>
      </div>
      <div className="flex items-center justify-center p-6">{children}</div>
    </div>
  );
}
