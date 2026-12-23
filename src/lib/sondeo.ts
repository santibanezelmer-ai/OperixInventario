/**
 * Consulta periódica que sólo trabaja cuando alguien mira la pantalla: se detiene con la pestaña oculta o sin
 * actividad, y espacia los reintentos si el servidor falla. Así la base de datos puede suspenderse.
 */
export interface OpcionesSondeo {
  consultar: () => Promise<unknown>;
  visible: () => boolean;
  intervalo: number;
  /** Tiempo sin actividad de la persona tras el cual se deja de consultar. */
  inactividad: number;
  esperaMaxima: number;
  ahora?: () => number;
}

export class Sondeo {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ultima = -Infinity;
  private ultimaActividad: number;
  private espera: number;
  private enCurso = false;
  private detenido = false;
  private ahora: () => number;

  constructor(private o: OpcionesSondeo) {
    this.ahora = o.ahora ?? Date.now;
    this.espera = o.intervalo;
    this.ultimaActividad = this.ahora();
  }

  /** Decide si corresponde consultar ahora, esperar o quedar en pausa. */
  revisar = () => {
    clearTimeout(this.timer);
    if (this.detenido || this.enCurso || !this.o.visible()) return;
    if (this.ahora() - this.ultimaActividad >= this.o.inactividad) return;
    const falta = this.ultima + this.espera - this.ahora();
    if (falta > 0) this.timer = setTimeout(this.revisar, falta);
    else void this.consultar();
  };

  /** La persona usó la página (o volvió a ella). */
  actividad = () => {
    const enPausa = this.ahora() - this.ultimaActividad >= this.o.inactividad;
    this.ultimaActividad = this.ahora();
    if (enPausa) this.revisar();
  };

  volver = () => {
    if (this.o.visible()) this.ultimaActividad = this.ahora();
    this.revisar();
  };

  /** Otra pestaña ya obtuvo el dato: no hace falta repetir la consulta. */
  recibido = () => { this.ultima = this.ahora(); this.espera = this.o.intervalo; this.revisar(); };

  detener = () => { this.detenido = true; clearTimeout(this.timer); };

  private async consultar() {
    this.enCurso = true;
    try {
      await this.o.consultar();
      this.espera = this.o.intervalo;
    } catch {
      this.espera = Math.min(this.espera * 2, this.o.esperaMaxima);
    } finally {
      this.enCurso = false;
      this.ultima = this.ahora();
      this.revisar();
    }
  }
}
