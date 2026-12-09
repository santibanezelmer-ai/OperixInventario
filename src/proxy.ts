import { NextResponse, type NextRequest } from "next/server";

// Verificación optimista: sin cookie de sesión se redirige al ingreso.
// La autorización real (sesión válida y permisos) se valida en cada página y ruta API.
export function proxy(req: NextRequest) {
  if (!req.cookies.get("operix_session")) {
    const url = new URL("/login", req.url);
    if (req.nextUrl.pathname !== "/") url.searchParams.set("volver", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|login|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
