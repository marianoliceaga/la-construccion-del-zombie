# La Construcción del Zombie

Juego 3D en tercera persona (parodia) ambientado en el microcentro de Mendoza: huí de las hordas de traje hasta el escudo de la Plaza Independencia y convertilos en zombies con el libro.

Online: https://juego.elqueleees.com

## Desarrollo

```bash
npm install
npm run dev        # servidor local (el ranking necesita las variables de Upstash)
npm run build      # build de producción en dist/
npm run mapa       # regenera public/mapa.json desde data-raw/osm.xml (requiere python3 + shapely)
```

- `src/` juego (three.js): mundo, colisiones, personajes, audio, lógica, HUD.
- `api/` funciones de Vercel para el ranking (Upstash Redis: `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
- `tools/` preprocesamiento del mapa de OpenStreetMap.

Mapa: © colaboradores de OpenStreetMap (ODbL).

## Publicación

El repo está conectado a Vercel (equipo TekTek): cada push a `main` se publica solo en https://juego.elqueleees.com.
