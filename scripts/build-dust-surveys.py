"""Make the shared CPU/WebGL dust volume from surveys and a CMZ cloud catalogue.

Run with a local copy of each source, see public/data/dust-surveys.md.
The large FITS image is read through a memory map. No survey requests at runtime.
"""
import argparse
import csv
import gzip
import json
from pathlib import Path

import numpy as np
from astropy.io import fits
from astropy.wcs import WCS
from astropy import units as u
from astropy_healpix import HEALPix
from scipy.ndimage import map_coordinates, gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
GRID = json.loads((ROOT / 'lib/rendering/dust-grids.json').read_text(encoding='utf-8-sig'))
SUN_X = -8277
E_TO_V = 2.8
KS_TO_V = 10.0


def smooth(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t*t*(3 - 2*t)


def slices(atlas, key):
    region = GRID[key]
    nx, ny, nz = region['shape']
    dx, dy, dz = region['step']
    x0, y0, z0 = region['origin']
    yy, xx = np.mgrid[0:ny, 0:nx]
    x = x0 - SUN_X + dx*xx
    y = y0 + dy*yy
    across = GRID['width'] // nx
    for k in range(nz):
        top = region['row'] + (k // across) * ny
        left = (k % across) * nx
        yield atlas[top:top+ny, left:left+nx], x, y, z0 + k*dz


def encode(tile, extinction, weight):
    # Square-root encoding keeps resolution for the diffuse high-latitude sky.
    # The second channel is the interpolation weight, never a second opacity.
    extinction = np.where(weight > 0, extinction, 0)
    tile[:, :, 0] = np.rint(255*np.sqrt(np.clip(extinction / GRID['maxMagnitudePerParsec'], 0, 1)))
    tile[:, :, 1] = np.rint(255*np.clip(weight, 0, 1))


def inner_volume(atlas, source):
    """Convert cumulative Ks extinction into a nonnegative differential field."""
    with source.open(encoding='utf-8') as f:
        rows = (line for line in f if line.strip() and not line.startswith('#'))
        fields = next(rows).strip().split('\t')
        units = next(rows).strip().split('\t')
        next(rows)
        if fields[:5] != ['GLON', 'GLAT', 'nb', 'r1', 'ext1'] or units[3:5] != ['kpc', 'mag']:
            raise ValueError('Expected VizieR J/A+A/453/635/table1 in the documented column order')
        table = np.genfromtxt(rows, delimiter='\t')
    if table.shape != (64881, 69):
        raise ValueError(f'Incomplete Marshall table: {table.shape}')

    # Each quarter-degree pencil beam has its own distance knots. Difference
    # the *cumulative* profile on common 100 pc shells before angular mixing.
    edges = np.arange(0., 15001., 100.)
    bins = (edges[1:]+edges[:-1])/2
    cube = np.zeros((801, 81, len(bins), 3), np.float32)
    for row in table:
        lon, lat = (row[0]+180) % 360 - 180, row[1]
        samples = row[3:3+int(row[2])*2].reshape(-1, 2)
        # Five catalogued intervals run back towards the Sun. Keep the
        # monotone prefix rather than turning those samples into clouds.
        first_reversal = np.flatnonzero(np.diff(samples[:, 0]) <= 0)
        if first_reversal.size:
            samples = samples[:first_reversal[0]+1]
        if len(samples) < 2:
            continue
        d = samples[:, 0]*1000
        a = samples[:, 1]
        profile = np.interp(edges, np.r_[0., d], np.r_[0., a])
        slope = KS_TO_V * np.diff(profile)/100
        gaps = np.diff(np.r_[0., d])
        spacing = gaps[np.minimum(np.searchsorted(d, bins), len(gaps)-1)]
        # A long, unbracketed gap is not evidence of an empty ray. Taper the
        # contribution over sparse intervals and at the last measured distance.
        w = (1 - smooth(spacing, 1400, 4200)) * smooth(d[-1]-bins, 0, 350)
        cell = cube[round((lon+100)*4), round((lat+10)*4)]
        cell[:, 0] = slope*w
        cell[:, 1] = w
        cell[:, 2] = w * (1 - smooth(spacing, 400, 2800))
    # Smooth the distance knots and interpolate the measured beams in XYZ.
    gaussian_filter(cube, (0.65, 0.65, 1., 0.), output=cube, mode='nearest')
    # The angular bins are far narrower than the radial bins. Interpolating
    # each beam independently leaves long radial streaks in a face-on view.
    # Average the weighted estimates on a physical scale in the disc, without
    # broadening the much thinner vertical profile or the local survey.
    dx, dy, _ = GRID['inner']['step']
    fine = (128 / dy, 128 / dx)
    coarse = (256 / dy, 256 / dx)
    for tile, x, y, z in slices(atlas, 'inner'):
        r = np.hypot(x, y)
        distance = np.hypot(r, z)
        lon, lat = np.degrees(np.arctan2(y, x)), np.degrees(np.arctan2(z, r))
        coords = [(lon+100)*4, (lat+10)*4, distance/100 - 0.5]
        a, w, close = [map_coordinates(cube[..., j], coords, order=1) for j in range(3)]
        # Use the narrow kernel only where neighbouring beams consistently
        # bracket the distance. An isolated short bin cannot create a spoke.
        detail = gaussian_filter(close, coarse, mode='constant')
        a, w = [detail * gaussian_filter(m, fine, mode='constant') +
                (1-detail) * gaussian_filter(m, coarse, mode='constant') for m in (a, w)]
        extinction = np.divide(a, w, out=np.zeros_like(a), where=w>0)
        w *= smooth(10-np.abs(lat), 0, 1.5) * smooth(x, 64, 400)
        w *= smooth(distance, 850, 1100) * smooth(12700-distance, 0, 800)
        w *= smooth(8128-np.abs(y), 0, 450) * smooth(620-abs(z), 0, 110)
        # Ks values become incomplete on the most obscured sightlines.
        # The radial bins cannot resolve the much thinner nuclear disc.
        # Cross-fade to the explicit central model instead of adding both.
        w *= smooth(np.hypot(x + SUN_X, y), 100, 280)
        encode(tile, extinction, w)


def local_volume(atlas, hdus):
    """Edenhofer et al. posterior mean, averaged over the Cartesian cell."""
    hdu = hdus['MEAN']
    if hdu.header['ORDERING'] != 'NEST' or 'Zhang' not in hdu.header['CUNIT']:
        raise ValueError('Expected nested HEALPix extinction density in E(ZGR) per pc')
    hp = HEALPix(nside=hdu.header['NSIDE'], order='nested')
    centers = hdus['RADIAL PIXEL CENTERS'].data.field(0)
    edges = hdus['RADIAL PIXEL BOUNDARIES'].data.field(0)
    inner = hdus['MEAN OF INTEGRATED INNER 68.8 PC'].data
    mean = hdu.data
    if mean.shape != (len(centers), hp.npix) or len(edges) != len(centers)+1:
        raise ValueError('Inconsistent radial and angular sampling')

    for tile, x, y, z in slices(atlas, 'local'):
        # Eight subcell centres, interpolated linearly along each HEALPix ray.
        distance = np.hypot(np.hypot(x,y), z)
        w = smooth(1232-distance, 0, 170) * smooth(560-abs(z), 0, 96)
        valid = w > 0
        if not valid.any():
            continue
        extinction = np.zeros_like(w)
        for dx, dy, dz in np.ndindex(2, 2, 2):
            X, Y, Z = x[valid]+8*dx-4, y[valid]+8*dy-4, z+8*dz-4
            r = np.hypot(X, Y)
            d = np.hypot(r, Z)
            pix = hp.lonlat_to_healpix(np.arctan2(Y, X)*u.rad, np.arctan2(Z, r)*u.rad)
            t = np.interp(d, centers, np.arange(len(centers)))
            lo = np.minimum(t.astype(int), len(centers)-2)
            rho = mean[lo, pix] * (1-(t-lo)) + mean[lo+1, pix] * (t-lo)
            rho = np.where(d < edges[0], inner[pix] / edges[0], rho)
            extinction[valid] += E_TO_V * rho / 8
        encode(tile, extinction, w)


def cloud_volume(atlas, nh2_path):
    """Project Feng et al.'s column-density contrasts inside CMZ apertures.

    The input is a 2-D column, not a depth measurement. Keep one dominant
    velocity mask per Walker III / Lipman V cloud, with an estimated depth
    x0. A contrast can redistribute a cloud's opacity, never add another
    dust screen. Where there is no coverage use the round profile alone.
    """
    field, header = fits.getdata(nh2_path, header=True)
    # The released 8.5 arcsec data use the non-standard nine-character
    # GLON--TAN / GLAT--TAN. Preserve the TAN projection and reference point.
    for k in ('CTYPE1', 'CTYPE2'):
        header[k] = header[k].replace('--TAN', '-TAN')
    wcs = WCS(header).celestial
    # Match the footprint of a 1 pc output cell before downsampling.
    pc_per_pixel = np.deg2rad(abs(header['CDELT2'])) * -SUN_X
    field = gaussian_filter(field, 1 / (2.355 * pc_per_pixel))
    if not np.isfinite(field).all():
        raise ValueError('This builder expects the complete Feng et al. column-density product')

    grid = GRID['clouds']
    nx, ny, nz = grid['shape']
    x, y, z = [start + np.arange(n)*step for n, start, step in
               zip(grid['shape'], grid['origin'], grid['step'])]
    yy, zz = np.meshgrid(y, z)
    loss = np.zeros((nz, ny, nx))
    with (ROOT / 'scripts/assets/cmz-clouds.csv').open(encoding='utf-8-sig') as f:
        clouds = list(csv.DictReader(f))
    for c in clouds:
        x0 = float(c['los_pc'])
        d = x0 - SUN_X
        # The catalogue origin of Sgr A* is l=-.056 deg, b=-.046 deg.
        y0 = d * np.tan(np.deg2rad(float(c['l_deg']) + .056))
        z0 = d * np.tan(np.deg2rad(float(c['b_deg']) + .046))
        radius = float(c['r_eff_pc'])
        # Equal projected area: 2 pi sigma^2 = pi R_eff^2.
        width = max(1.2, radius / np.sqrt(2))
        depth = max(6., width)
        aperture = np.exp(-.5 * ((yy-y0)**2 + (zz-z0)**2) / width**2)
        lon = np.rad2deg(np.arctan2(yy, d)) - .056
        lat = np.rad2deg(np.arctan2(zz, np.hypot(d, yy))) - .046
        px, py = wcs.all_world2pix(lon, lat, 0)
        edge = np.minimum.reduce([px, py, field.shape[1]-1-px, field.shape[0]-1-py])
        mask = smooth(edge*pc_per_pixel, 0, 5)
        if (mask*aperture).sum() > .05*aperture.sum():
            # Relative substructure, not N(H2) converted to visual extinction.
            column = map_coordinates(field, [py, px], order=1, mode='nearest')
            mean = np.average(column, weights=mask*aperture)
            shape = aperture * (1 + mask * np.clip(column / mean - 1, -.92, 1.5))
            aperture = shape * (aperture.sum()/shape.sum())
        # The unresolved effective column integrates to the same amount as
        # a round reference cloud with 3 mag on axis. Clip on the voxel scale.
        profile = np.exp(-.5*((x-x0)/depth)**2)/(np.sqrt(2*np.pi)*depth)
        loss += 3. * aperture[:,:,None] * profile
    for k,(tile, _, _, _) in enumerate(slices(atlas, 'clouds')):
        encode(tile, loss[k], 1.)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('marshall', type=Path)
    parser.add_argument('edenhofer', type=Path)
    parser.add_argument('nh2', type=Path)
    args = parser.parse_args()
    atlas = np.zeros((GRID['height'], GRID['width'], 2), dtype=np.uint8)
    inner_volume(atlas, args.marshall)
    with fits.open(args.edenhofer, memmap=True) as hdus:
        local_volume(atlas, hdus)
    cloud_volume(atlas, args.nh2)
    out = ROOT / 'public' / GRID['path'].lstrip('/')
    out.write_bytes(gzip.compress(atlas.tobytes(), compresslevel=9, mtime=0))
    print(f'{out.name}: {out.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
