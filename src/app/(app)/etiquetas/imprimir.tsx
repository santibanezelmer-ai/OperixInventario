"use client";
import { Printer } from "lucide-react";
export const BotonImprimir = () => <button className="btn-primario" onClick={() => window.print()}><Printer className="size-4" /> Imprimir</button>;
