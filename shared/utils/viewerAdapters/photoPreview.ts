// An edited photo shown at once, while the server prepares the full-quality one.
// It lies over the panorama and under the tripod cover, arrows and hotspots:
// the panorama itself isn't reloaded, so the view never jumps.
import * as THREE from 'three'

/** A flat, undistorted crop of the panorama (the backend's ViewSpec). */
export type CropView = { yaw: number; pitch: number; fovDeg: number }

export type PhotoPreview = {
  image: HTMLImageElement | HTMLCanvasElement
  /** The image is this crop. Absent: it's the whole 360° photo. */
  view?: CropView
}

/** Above the panorama and the next room in a walk (1), below the tripod cover. */
const RENDER_ORDER = 1.5
const PLANE_DISTANCE = 5
const FADE_MS = 220

/**
 * Where a crop's corners are (top left, top right, bottom right, bottom left):
 * their direction, and how far away for a crop lying flat at distance 1.
 */
export function cropCorners({ yaw, pitch, fovDeg }: CropView): Array<{ yaw: number; pitch: number; distance: number }> {
  const t = Math.tan((fovDeg / 2) * Math.PI / 180)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  return [[-t, t], [t, t], [t, -t], [-t, -t]].map(([x, y]) => {
    const up = y! * cp + sp, ahead = cp - y! * sp
    return { yaw: yaw + Math.atan2(x!, ahead), pitch: Math.atan2(up, Math.hypot(x!, ahead)), distance: Math.hypot(1, x!, y!) }
  })
}

function geometryOf(viewer: any, view?: CropView): THREE.BufferGeometry {
  // The same sphere as PSV's equirectangular adapter.
  if (!view) return new THREE.SphereGeometry(10, 64, 32, -Math.PI / 2).scale(-1, 1, 1)
  const at = cropCorners(view).flatMap(c =>
    viewer.dataHelper.sphericalCoordsToVector3({ yaw: c.yaw, pitch: c.pitch }, new THREE.Vector3(), c.distance * PLANE_DISTANCE).toArray())
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  return geo
}

export function createPhotoPreviewLayer(viewer: any) {
  type Layer = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  let shown: { preview: PhotoPreview; mesh: Layer } | null = null
  const meshes = new Set<Layer>()

  function drop(mesh: Layer) {
    if (!meshes.delete(mesh)) return
    viewer.renderer.removeObject(mesh)
    mesh.geometry.dispose()
    mesh.material.map?.dispose()
    mesh.material.dispose()
    viewer.needsUpdate()
  }

  function fadeOut(mesh: Layer, ms: number) {
    const start = performance.now()
    const step = () => {
      if (!meshes.has(mesh)) return
      const left = 1 - (performance.now() - start) / ms
      if (left <= 0) { drop(mesh); return }
      mesh.material.opacity = left
      viewer.needsUpdate()
      requestAnimationFrame(step)
    }
    step()
  }

  return {
    showing: () => !!shown,
    /** Shows this preview; null fades back to the photo underneath. */
    set(preview: PhotoPreview | null, fadeMs = FADE_MS) {
      if (preview === (shown?.preview ?? null)) return
      const before = shown?.mesh
      shown = null
      if (preview) {
        const map = new THREE.Texture(preview.image)
        map.needsUpdate = true
        const mesh: Layer = new THREE.Mesh(
          geometryOf(viewer, preview.view),
          new THREE.MeshBasicMaterial({ map, side: preview.view ? THREE.DoubleSide : THREE.FrontSide, transparent: true, depthTest: false, depthWrite: false }),
        )
        mesh.renderOrder = RENDER_ORDER
        mesh.frustumCulled = false
        mesh.raycast = () => {}   // clicks go to the panorama
        meshes.add(mesh)
        viewer.renderer.addObject(mesh)
        viewer.needsUpdate()
        shown = { preview, mesh }
      }
      if (before) preview ? drop(before) : fadeOut(before, fadeMs)
    },
    destroy() {
      shown = null
      for (const mesh of [...meshes]) drop(mesh)
    },
  }
}
