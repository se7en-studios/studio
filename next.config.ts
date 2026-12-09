import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El editor de carruseles lee la plantilla de los PNG/MP4 para la vista previa en vivo.
  outputFileTracingIncludes: {
    "/admin/carruseles/[id]": ["./scripts/carrusel/plantilla.html"],
  },

  images: {
    // Se sirven tal cual están en /public (ya son WebP livianos, ninguno pasa de
    // 400 KB). El optimizador de Vercel tiene cupo en el plan Hobby: cuando se
    // agota devuelve 402 y el navegador muestra la imagen rota.
    unoptimized: true,
  },

  // Cabeceras de seguridad. En todo el sitio: el navegador no adivina tipos de
  // archivo y los links salientes no llevan la dirección completa. El panel,
  // además, no se puede mostrar dentro de otra página (evita que lo incrusten
  // para hacer clic por vos). El sitio público no se toca más que eso: no se le
  // pone CSP para no romper shaders, fuentes ni Analytics.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/admin/:path*", // también /admin: el comodín acepta cero tramos
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // Las páginas públicas con token (propuestas y portal de clientes): tampoco se
      // incrustan (aceptar y aprobar son botones) y el token no sale en el Referer.
      ...["/propuesta/:path*", "/portal/:path*"].map((source) => ({
        source,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
    ];
  },

  // Páginas que se sacaron del sitio. Van a 308 y no a 404 porque pueden
  // quedar enlaces viejos dando vueltas, y porque un 404 tira a la basura lo
  // que esas URLs hubieran acumulado en buscadores. El destino es el tema
  // sobreviviente más cercano, no la home: mandar todo a la home es lo mismo
  // que perderlo.
  async redirects() {
    return [
      { source: "/security", destination: "/tech", permanent: true },
      { source: "/design-system", destination: "/tech", permanent: true },
      { source: "/playground", destination: "/tech", permanent: true },
      { source: "/roi", destination: "/pricing", permanent: true },
      // La propuesta «Consola» se probó en /consola antes de pasar a ser la home.
      { source: "/consola", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
