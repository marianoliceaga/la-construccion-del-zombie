# Personajes Rocketbox → GLB

Los personajes realistas del juego salen de [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (licencia MIT).
`convertir.html` los pasa a los GLB livianos de `public/personajes/` usando el mismo three.js del juego.

## Qué hace

- Une las texturas de cuerpo, cabeza y pelo en un atlas WebP: un solo material y una sola llamada de dibujo por personaje.
- Suelda e indexa los vértices (de ~22.000 a ~4.500 por avatar).
- Guarda el pelo con alfa' = 128 + alfa/2 y corte 0.75, para que el canvas no pierda el color de los mechones.
- Exporta las animaciones aparte (`animaciones.glb`) sobre el esqueleto solo. Antes de quitar el avance de la raíz mide la velocidad natural de cada clip, que va en `VEL` de `src/personajesReales.js`.

## Cómo regenerar

1. Bajar del repositorio de Rocketbox, sin Git LFS, solo lo necesario:
   - `Assets/Avatars/Professions/Business_Male_01..07/Export/*.fbx` con sus `Textures/*.tga`
   - `Assets/Avatars/Adults/Male_Adult_06/Export/...`
   - para los transeúntes: `Assets/Avatars/Adults/Female_Adult_01`, `04`, `08` y `Male_Adult_01`, `08`, `12`
   - de `Assets/Animations/`: `f_walk_neutral_01`, `m_walk_neutral_01`, `m_run_neutral_01`, `m_run_fast_01`, `m_walk_drunk`, `m_walk_bruised` y `m_idle_breathe_01`

   Dejarlo así: `<carpeta>/<Avatar>/<Avatar>.fbx`, `<carpeta>/<Avatar>/Textures/` y `<carpeta>/anim/*.fbx`.
2. Servir `<carpeta>` con CORS en `http://127.0.0.1:5181/`, o en otra dirección pasada como `?fuente=`.
3. Con `npm run dev`, abrir `/tools/rocketbox/convertir.html` y llamar desde la consola, o desde Playwright:
   - `await convertir('Business_Male_01', 1024)`: devuelve `{ log, datos }`, con el GLB en base64.
   - `await animaciones()`
4. Guardar cada resultado en `public/personajes/`:
   - `protagonista.glb`: Male_Adult_06, con S = 2048
   - `traje1..7.glb`: Business_Male_01..07, con S = 1024
   - `animaciones.glb`
   - `movil/`: versiones livianas para calidad media y baja, con texturas 4 veces más chicas (protagonista con S = 1024, trajes con S = 512)
   - `transeuntes/`: la gente común que camina por las veredas (`src/transeuntes.js`), con S = 512:
     - `mujer1..3.glb`: Female_Adult_01, 04 y 08
     - `hombre1..3.glb`: Male_Adult_01, 08 y 12
     - `caminarF.glb`: la caminata femenina, con `await animaciones({ caminarF: 'f_walk_neutral_01' })` (mide 1,214 m/s, que va en `VEL.F` de `src/transeuntes.js`)

`inspeccionar.html` muestra la estructura de un FBX: huesos, materiales, escala y avance de la raíz.
