# Inventario · El Clandestino (Bo. Islote, Arecibo)

App de inventario para FOH (barra) y BOH (cocina), con pedidos por suplidor, aprobación por WhatsApp y reporte de compras del mes.
Es una copia de la app de El Almacén Clandestino con su propio logo, sus colores, sus productos y sus datos.
No comparte nada con la app de El Almacén.

## Qué trae

- **Barra (FOH):** 139 productos de la hoja "Inventario Clandestino". Se cuentan en dos lugares: **Vagón** y **Barra**.
- **Cocina (BOH):** 115 productos.
- **Conteo inicial:** fechado el 28 de diciembre. Si fue otro día, cambia la fecha en Ajustes → Historial de conteos.
- **Costos:** 34 productos, sacados de la columna "Total inventory cost". Los demás se llenan al recibir una compra o en Ajustes.

## Cómo publicarla (una sola vez)

1. **GitHub:** crea un repositorio nuevo, por ejemplo `inventario-clandestino`. Sube el **contenido** de esta carpeta (`public`, `netlify`, `netlify.toml`, `package.json`, `README.md`), no la carpeta completa.
2. **Netlify:** *Add new project → Import an existing project → GitHub* y escoge ese repositorio.
   - Build command: *(vacío)*
   - Publish directory: `public`
   - Functions directory: `netlify/functions`
3. **Variables de entorno** (*Project configuration → Environment variables*):
   - `GERENCIA_PIN`: el PIN de gerencia. Da acceso a todo, incluyendo aprobar y rechazar pedidos.
   - `TL_PIN`: el PIN de los team leaders. Da acceso a todo menos aprobar y rechazar pedidos.

   Los dos tienen que ser distintos. Sin ellos no entra nadie.

   Después de añadirlas, ve a *Deploys → Trigger deploy*.
4. Abre el enlace, entra con tu PIN y añade la app a la pantalla de inicio de cada teléfono.

## WhatsApp (opcional)

Los pedidos aprobados salen por WhatsApp solo si se configuran estas variables:

| Variable | Qué es |
|---|---|
| `KAPSO_API_KEY` | La llave de Kapso |
| `KAPSO_PHONE_NUMBER_ID` | El número de WhatsApp de El Clandestino en Kapso |
| `KAPSO_WEBHOOK_SECRET` | La clave del webhook de Kapso que apunta a `/api/wa-webhook` |
| `BUSINESS_NAME` | Opcional. Por defecto: `El Clandestino (Bo. Islote, Arecibo)` |
| `WA_TEMPLATE` | Opcional. Por defecto: `pedido_aviso_clandestino` |

Sin estas variables, la app funciona igual, pero aprobar un pedido muestra un error en vez de enviarlo.
