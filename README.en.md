<div align="center">

<a href="https://nightflight.xelope.fun/en">
  <img src="public/brand/logo-starboat.webp" width="112" alt="Galactic Nightflight — Starboat logo" />
</a>

# Galactic Nightflight

### One galaxy. Countless skies.

What would the stars look like from a planet elsewhere in the Milky Way?

**[Visit the website](https://nightflight.xelope.fun/en) · [Open the observatory](https://nightflight.xelope.fun/observe?lang=en) · [Chinese](README.md)**

In your browser · Three-dimensional travel · Observed catalogues and models · MITNC-1.1

</div>

[![Milky Way panorama by ESO/S. Brunier](public/brand/milky-way-1920.webp)](https://nightflight.xelope.fun/en)

<sub>Milky Way photograph used on the project homepage · © ESO/S. Brunier · <a href="https://www.eso.org/public/images/eso0932a/">Original image</a> · Creative Commons Attribution 4.0 (CC BY 4.0)</sub>

---

**[About](#about) · [Interface in action](#interface-in-action) · [Features](#features) · [Start observing](#start-observing) · [Data and models](#data-and-models) · [Run locally](#run-locally) · [Contribute](#contribute) · [License](#license)**

## About

Galactic Nightflight is a three-dimensional sky simulator built around the observer's position. Stay near the Sun to find familiar stars, travel into the inner disc, move to the outskirts, or rise above the galactic plane and look back.

As you move, the application recalculates each object's direction, distance and brightness from its position relative to you. Integrated galactic light and dust extinction are also recomputed for the observing location. Twilight, atmosphere and visual-response settings determine how that sky appears.

Observed data, statistical models and artistic assets are identified separately. The project is intended for exploration and visual understanding; it remains an interactive approximation. See [scientific scope](#scientific-scope-and-limitations) for the practical limits.

| Online entry | What you will find |
| --- | --- |
| **[nightflight.xelope.fun](https://nightflight.xelope.fun/)** | Chinese homepage, the project's default language |
| [English homepage](https://nightflight.xelope.fun/en) | Introduction and star-flight navigation in English |
| [Open the observatory](https://nightflight.xelope.fun/observe?lang=en) | Full-screen sky and observing tools, with an English / Chinese switch |
| [Alternative address](https://galactic-sky-physics.blush-eel-3740.chatgpt.site/) | The same website at its original hosting address |

The website is publicly accessible. No installation is required.

## Interface in action

The observatory supports English and Chinese. Switch language at the top right to keep the current view, position and time. The screenshots below show the English interface.

The website’s Getting started section includes recorded demonstrations. Only the visible, selected demo plays, with a still-image option: [Look around](public/guide/en/look.gif) · [Change position](public/guide/en/move.gif) · [Find an object](public/guide/en/inspect.gif).

### Move to another part of the galaxy

Open **Position** and choose **Inner galaxy**. The marker and coordinates follow your new position. Use **View** to turn the camera independently.

[![Position jump: Inner galaxy selected, with updated observer coordinates and sky](public/guide/en/position-jump.jpg)](public/guide/en/position-jump.jpg)

### Adjust atmosphere and display brightness

In **Optics → Atmosphere**, choose space, clear sky or haze. Adjust the horizon tilt and explore twilight. Use the **Camera** tab to change exposure.

[![Atmosphere controls for haze, horizon and twilight](docs/images/en/atmosphere.jpg)](docs/images/en/atmosphere.jpg)

### Search for a star and inspect its data

Open **Search** and enter “Sirius”. Select the result to see the current distance and estimated apparent magnitude above the catalogue values. Move to another location and compare the two sets of readings.

<table>
  <tr>
    <td width="50%"><strong>Enter a name and find the object</strong></td>
    <td width="50%"><strong>Locate it and inspect its data</strong></td>
  </tr>
  <tr>
    <td><a href="docs/images/en/object-search.jpg"><img src="docs/images/en/object-search.jpg" width="480" alt="Sirius in the search results" /></a></td>
    <td><a href="public/guide/en/star-details.jpg"><img src="public/guide/en/star-details.jpg" width="480" alt="Sirius selected with observed catalogue data and current distance in the side panel" /></a></td>
  </tr>
</table>

Click either image for a larger view. Search accepts English and Chinese names and supported catalogue identifiers.

The visible-light camera starts at zero exposure compensation. In **Optics → Camera**, compare **Enhanced** with **Observational**. Open **Data** to see separate all-sky counts for catalogued and simulated stars. **Catalogue only** selects from the full Gaia bright sample at any position and removes statistical stars and galaxies. The diffuse Milky Way remains a model.

### Explore a nebula and its image source

In **Atlas**, select **Orion Nebula M42**. The camera centres on the nebula and the details panel shows its distance, aliases and original image source. Clusters and galaxies are also available.

[![Orion Nebula camera close-up with English object description and distances](docs/images/en/nebula-details.jpg)](docs/images/en/nebula-details.jpg)

<sub>Nebula imagery in the screenshot: © ESO/G. Beccari · <a href="https://www.eso.org/public/images/eso1723a/">Original photograph</a> · Creative Commons Attribution 4.0 (CC BY 4.0). Photographic colours in the camera close-up do not represent naked-eye vision.</sub>

## Features

| Feature | What it does |
| --- | --- |
| **Free flight** | Hold W to fly along the reticle or S to reverse. On touchscreens, hold a movement button while dragging the sky with a second finger. Fly beside a black hole, star or nebula and watch it change with distance. In the atlas, choose **Fly closer** or **Fly past** for a guided trip. Lock the target and move sideways to orbit. The [model notes](public/data/space-flight.md) distinguish measured inputs from illustrative details. |
| **Travel through space** | Jump between seven galactic presets or adjust your position with the map, distance and angle controls. Stars are reprojected individually. Use **Copy view link** under **Position** to recall your Galactic position, camera, time and layers. Reloading a black-hole close-up or an atlas photograph restores the target and zoom. You can also copy the link from its details. Earth locations are excluded. |
| **Look and track** | Drag the sky, change the field of view and look toward the galactic centre, outskirts or poles. Enable **Track centre** under **Position** to face the Galactic Centre as you move. Drag the sky to release it. |
| **Advance time** | Play, pause or reverse motion at 1–100,000 simulated years per real second. Optionally let the observer follow an approximate orbit. |
| **Observe from Earth** | Choose latitude, longitude and UTC time. Keep your local heading and altitude fixed to watch the sky move as Earth turns. |
| **Set the atmosphere** | Choose space, a clear Earth-like atmosphere or light haze. Adjust the local star’s altitude and azimuth to compare night, twilight and day. |
| **Galactic Centre** | Compare estimated visible and near-infrared transmission in **Data**, then visit the nuclear cluster from **Position**. |
| **Black holes** | Vary the observer angle and spin, inspect a thermal disc or use the source grid to see gravitational deflection. Choosing an atlas object leaves the close-up. Its detail card includes zoom buttons and a field angle that refits the view. |
| **Change visual response** | Compare naked-eye, dark-adapted, visible-camera and near-infrared displays. In the visible camera, press C to compare subdued colours and stronger midtone contrast at the same extinction. |
| **Find objects** | Search loaded objects by name or catalogue identifier. Select observed stars, nebulae, clusters and galaxies to inspect available data and sources. |
| **Favourites** | Use the star button in the details panel to save an object in this browser. Open **Find objects → Favourites** to locate it again from your current viewpoint. |
| **Deep sky tour** | Explore eight objects, or select a photograph in “All stops”. Exit to restore the previous view and settings. “Explore here” keeps the current view and opens the object details. |
| **Sky photos** | Use the camera button to preview and download a PNG with the viewing angles and photo credits. The browser creates the image locally and leaves out the controls. |
| **Observe without clutter** | Hide controls and optionally enter full screen in supported browsers. Use “Show controls” to return. |
| **Night music** | [*Beyond Daylight*](public/music/README.md) features 12 electronic and orchestral pieces totalling 28:15. Preview the theme at home and continue in the observatory. Listen by region, in album order, on repeat or with quiet gaps. |

The opening scene combines ESO/S. Brunier’s Milky Way panorama with a simulated planet, clouds and sunrise. You can pause motion. With reduced motion enabled, the homepage shows a still and the tour waits for you to start playback.

## Start observing

1. **Look around.** Open the [observatory](https://nightflight.xelope.fun/observe?lang=en). Drag to turn, pinch or scroll to zoom. Tap the field of view to reset it. Use the question mark to reopen the tutorial.
2. **Change position.** Open **Position** and move from the solar neighbourhood to the inner disc. Drag the map to return to the disc plane, then adjust the angle to move above or below it.
3. **Choose observing conditions.** Use **Optics** to adjust response, twilight and atmosphere. Pause time to compare parallax, then play to explore motion. Tap the clock readout to change speed.

### Seven galactic starting points

| Preset / interface label | What to explore |
| --- | --- |
| **Solar neighbourhood** | Find and inspect catalogue stars in a familiar sky. |
| **Inner galaxy** | Move inward and compare the directions and brightness of nearby stars. |
| **Near the bulge** | Look into the central region from slightly above the plane. |
| **Outer disc** | Look back from the outskirts and compare foreground stars with integrated light. |
| **Above the disc** | Leave the disc and examine the galactic band and dust lanes. |
| **Below the disc** | Look up from the other side to compare dust and spiral arms. |
| **Far side** | Look across the galaxy from the side opposite the Sun. |

**Position** also includes **Earth**, with local horizon coordinates and a separate calendar clock. The terrain is illustrative and does not depict the selected geographic location.

To start the tour, open `/observe?lang=en&tour=m42` on your site. Each stop lasts 18 seconds. With the sky focused, press Space to pause or resume and use the left and right arrows to change stops. Dragging or zooming pauses the tour. The URL stores the selected stop. Opening it again starts from the default observing position.

### Common controls

| Input | Action |
| --- | --- |
| Hold and drag the sky / touch and drag | Turn the view |
| Mouse wheel, pinch or zoom buttons | Change the field of view |
| Click a queryable object | Open stellar or deep-sky information |
| `/` | Open object search |
| `Esc` | Close search or object selection |
| Arrow keys, `+` / `-` | Turn or zoom while the sky canvas has focus |
| `F` | Open or close flight controls at your present position |
| `W` / `S`, `A` / `D`, `Q` / `E` | Forward or back, left or right, down or up. Manual travel keeps your field of view fixed. |
| `[` / `]`, Space | Change flight speed or brake. Drag to take control during a guided flight. |
| “Track centre” | Track the galactic centre during travel or time playback |
| “Tutorial” | Reopen the tutorial. Completion is saved in the current browser. |

Turn off centre lock to look freely. If you cannot find an object, check whether it is in the loaded catalogue and above the current horizon.

## Observational imagery

Credited astronomical photographs appear on the homepage and as optional overlays for selected deep-sky objects. The observatory projects these images at each object's direction and angular scale. The gallery below shows observational assets used by the project.

<table>
  <tr>
    <td width="50%"><a href="https://www.eso.org/public/images/eso1723a/"><img src="public/deep-sky/orion-nebula-wide.jpg" width="480" alt="Observational photograph of the Orion Nebula" /></a></td>
    <td width="50%"><a href="https://esahubble.org/images/heic1502b/"><img src="public/deep-sky/andromeda-wide.jpg" width="480" alt="Observational photograph of the Andromeda Galaxy" /></a></td>
  </tr>
  <tr>
    <td><strong>Orion Nebula</strong><br />© ESO/G. Beccari · CC BY 4.0</td>
    <td><strong>Andromeda Galaxy</strong><br />NASA, ESA, Digitized Sky Survey 2<br />Acknowledgement: Davide De Martin · CC BY 4.0</td>
  </tr>
</table>

Exposure, observing bands and display processing affect photographic colours. These colours do not directly represent naked-eye vision. See [third-party notices](THIRD_PARTY_NOTICES.md) for the full credits and terms.

## Data and models

The program first subtracts the observer's position from each object's position to obtain a relative direction and distance. Stellar luminosity, intervening dust, observing conditions and camera orientation then determine the rendered sky.

| Component | Current content | Basis and role |
| --- | --- | --- |
| **Observed bright stars** | 7,369 stars with usable distances | A processed Yale Bright Star Catalogue subset with Hipparcos distances fills the bright end. [Provenance](public/data/bright-star-catalog-source.json). |
| **Gaia observations** | 69,421 stars | A bright subset of Gaia Data Release 3 (DR3), with three position and three velocity components. [Selection and provenance](public/data/gaia-dr3-bright-6d-source.json). |
| **Statistical model stars** | 184,320 large-scale tracers plus a local population | The [global model](lib/rendering/model-star-catalog.ts) samples the thin and thick discs, bar, bulge, nuclear region and stellar halo. Away from the Sun a [foreground model](public/data/resolved-foreground.md) adds stars in luminosity bins out to 225 pc from the observer. Simulated stars have no catalogue ID. |
| **Integrated light and dust** | Three-dimensional emission and extinction | [Local and inner-disc dust maps](public/data/dust-surveys.md) constrain the volume. A model fills gaps. The Data panel compares estimated visible and near-infrared transmission at three distances along your line of sight. |
| **Extragalactic objects** | Nearby-galaxy catalogue and 2,048 statistical background galaxies | Catalogue targets have observational sources; statistical background objects are not individually identified real galaxies. [Catalogue](lib/rendering/extragalactic-catalog.ts). |
| **Black holes and lensing** | Sagittarius A*, Cygnus X-1 and M87* | [Kerr ray tracing](public/data/black-hole-physics.md) runs in WebGL or a C++ WebAssembly worker. Disc orientation, spin and accretion settings are illustrative. |
| **Imagery and terrain** | Astronomical photographs, generated logos and rocky landscapes | Photographs supply image layers; terrain represents a hypothetical planetary environment. [Asset notices](THIRD_PARTY_NOTICES.md). |

These figures describe the current catalogues or models, not the number visible in a particular view or a complete inventory of the Milky Way. Model stars are statistical samples and do not establish real stellar identities.

### Scientific scope and limitations

- **Coverage is limited.** Observational subsets and parameterized models are used. Galaxy-wide source counts, consistent observing bands and an absolute light budget have not been fully calibrated.
- **Motion is a preview.** Stars are extrapolated from fixed initial velocities; observer orbits use an approximate gravitational potential. Long runs are not precise individual stellar-orbit predictions.
- **Atmosphere and response are approximate.** Earth-like atmosphere, dark adaptation and camera response support comparisons. They do not reproduce a specific site's weather or a calibrated camera. The near-infrared display is not human colour vision.
- **Deep-sky photographs remain two-dimensional.** Object centres are reprojected as the observer moves, but the photographs cannot reconstruct full internal structure from arbitrary viewpoints.
- **Strict scientific checks are separate from the preview.** The repository retains stronger scientific-data requirements. A working interactive scene does not mean all high-precision requirements have been met.

Read more: [science and display notes](public/data/SCIENCE_DISPLAY_UPDATE.md) · [data directory](public/data) · [third-party sources](THIRD_PARTY_NOTICES.md).

## Run locally

Install **Node.js 22.13 or later** and npm. Build scripts require Bash and GNU `timeout`; Linux or Windows Subsystem for Linux (WSL) is recommended. Other systems need equivalent commands available first.

~~~bash
git clone https://github.com/LopoaySyen/galactic-nightflight.git
cd galactic-nightflight
npm ci
npm run dev
~~~

The development server prints its local address. The repository contains the required catalogue subsets and images. No astronomy-service key or database is needed.

### Data services and sky caches

- Name and identifier search runs in the browser. The edge service returns a compact Gaia magnitude index at `/api/gaia/v1/magnitudes.bin` and a single record by sample number. Near the Sun the camera, dark-adapted and infrared views load Gaia positions and velocities after the first view is ready. Choosing **Catalogue only** also requests that data. The renderer omits known duplicates in the nearby supplement. Picking resolves the original sample row locally. The `/api/music/` endpoint supports byte ranges for seeking.
- See [survey inputs and build instructions](public/data/dust-surveys.md). Run `scripts/build-dust-surveys.py` after changing survey data and `node scripts/build-galaxy-field-cache.mjs` after changing the base Galaxy model. Rebuild the solar view after either change.
- The initial view uses [three-band radiance and statistical point data](scripts/build-observer-sky.mjs). Projection, atmosphere and exposure are applied at runtime. After changing galactic emissivity, stellar populations or extinction, run `node scripts/build-observer-sky.mjs`. Use `--bands-only` or `--points-only` for a single affected file. When updating a cached dataset, change its version in the generator and loader together.

### Check and build

~~~bash
npm run typecheck
npm run test:core
npm run build
node --test tests/*.test.mjs
~~~

The final command includes checks of built output, so run it after the build. Alternatively, `npm test` builds the project and runs all tests.

With Playwright CLI installed, you can check the transition from all three black holes to eight atlas photographs against a running local server. Substitute its port below. In an isolated browser context the check verifies the observing site, field of view, painted area of each photograph and removal of the close-up layer.

```bash
playwright-cli -s=atlas open http://127.0.0.1:5173/observe
playwright-cli -s=atlas run-code --filename=scripts/check-atlas-navigation.js
playwright-cli -s=atlas run-code --filename=scripts/check-space-flight.js
playwright-cli -s=atlas run-code --filename=scripts/check-flight-devices.js
playwright-cli -s=atlas close
```

### Project structure

| Location | Contents |
| --- | --- |
| [`app/`](app) | Chinese and English homepages, full-screen observatory and interface |
| [`native/kerr.cpp`](native/kerr.cpp) | Software Kerr ray tracing. The prebuilt module is included. With Zig 0.14.1 on PATH, use `node scripts/build-kerr-wasm.mjs` to rebuild it. |
| [`lib/physics/`](lib/physics) | Coordinates, distance, photometry, dust and dynamics |
| [`lib/observation/`](lib/observation) | Human vision, camera response and light-travel calculations |
| [`lib/rendering/`](lib/rendering) | Projection, catalogues, image compositing, background computation and GPU drawing |
| [`worker/`](worker) | Cloudflare entry point, Gaia catalogue service and music streaming |
| [`lib/landing/`](lib/landing) | Homepage copy, navigation and star-flight effects |
| [`public/`](public) | Catalogues, provenance, logos, photographs and terrain |
| [`tests/`](tests) | Physics, interaction logic, architecture and built-output checks |
| [`scripts/`](scripts) | Data generation, builds and public-source export tools |

The interface uses React and TypeScript. Vite / vinext handle development and builds, with production output targeting Cloudflare Workers. Build output is written to `dist`. The public hosting configuration contains generic settings; configure your own hosting project and domain when deploying independently.

<details>
<summary>Maintainers: export a public source snapshot</summary>

~~~bash
node scripts/export-public-source.mjs /absolute/path/to/new-directory
~~~

The exporter excludes dependency caches, build output, private history and the original site's identity, and checks for common credential formats. Use a new directory outside the checkout.

</details>

## Contribute

Report problems through [Issues](https://github.com/LopoaySyen/galactic-nightflight/issues) or submit improvements. For rendering or performance reports, include your browser and device, observer position, visual-response and atmosphere settings, and steps to reproduce. For time-playback issues, include the rate and simulated time too.

When contributing astronomical data or imagery, include its source, license, units, coordinate system and coverage. Changes to physics or projection should include numerical evidence or a test that verifies the result.

Author: [LopoaySyen](https://github.com/LopoaySyen) · Project citation: [CITATION.cff](CITATION.cff)

## License

Original code is available under the **[MIT + No Capture License (MITNC-1.1)](LICENSE)**. Section 2 defines exclusions based on restrictions on AI research and access to models. Other users may use, modify, distribute and sell the code under the license terms. Keep the copyright notice, complete license, SPDX identifier and associated attribution in copies and substantial portions.

Third-party catalogues, photographs and dependencies retain their own licenses. Check their source terms before reuse or redistribution.

[Copyright and attribution](NOTICE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Usage and citation guidance](COMMERCIAL-LICENSING.md)

---

<div align="center">

**[Start observing ↗](https://nightflight.xelope.fun/observe?lang=en)**

[Chinese](README.md) · [English](README.en.md)

</div>
