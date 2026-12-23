import Link from "@/components/ui/enlace";
import { ShieldAlert } from "lucide-react";
export default function SinAcceso() {
  return (
    <div className="card card-body mx-auto mt-10 max-w-lg text-center">
      <ShieldAlert className="mx-auto size-10 text-amber-500" />
      <h1 className="mt-3 text-lg font-semibold">Acceso no autorizado</h1>
      <p className="mt-1 text-sm text-slate-600">Su rol no tiene permisos para esta sección. Si lo necesita, solicítelo al administrador del sistema.</p>
      <Link href="/" className="btn-primario mt-5">Ir al inicio</Link>
    </div>
  );
}
