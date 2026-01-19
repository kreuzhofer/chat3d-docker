import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'

interface ModelViewerProps {
  modelData: string | null // base64 encoded STL file
  loading?: boolean
}

export default function ModelViewer({ modelData, loading }: ModelViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const meshRef = useRef<THREE.Mesh | null>(null)

  useEffect(() => {
    if (!containerRef.current) return

    // Setup scene
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf0f0f0)
    sceneRef.current = scene

    // Setup camera
    const camera = new THREE.PerspectiveCamera(
      75,
      containerRef.current.clientWidth / containerRef.current.clientHeight,
      0.1,
      1000
    )
    camera.position.set(100, 100, 100)
    cameraRef.current = camera

    // Setup renderer with shadows
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.2
    containerRef.current.appendChild(renderer.domElement)
    rendererRef.current = renderer

    // Setup controls
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.05
    controlsRef.current = controls

    // Add lights - lower ambient for more contrast
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3)
    scene.add(ambientLight)

    // Key light (main)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.0)
    keyLight.position.set(100, 150, 100)
    keyLight.castShadow = true
    scene.add(keyLight)

    // Fill light (softer, opposite side)
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4)
    fillLight.position.set(-100, 50, -50)
    scene.add(fillLight)

    // Rim light (back lighting for edge definition)
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.6)
    rimLight.position.set(0, 50, -150)
    scene.add(rimLight)

    // Top light (illuminates inside of hollow objects)
    const topLight = new THREE.DirectionalLight(0xffffff, 0.5)
    topLight.position.set(0, 200, 0)
    scene.add(topLight)

    // Add grid helper
    const gridHelper = new THREE.GridHelper(200, 20)
    scene.add(gridHelper)

    // Animation loop
    const animate = () => {
      requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // Handle resize
    const handleResize = () => {
      if (!containerRef.current || !camera || !renderer) return
      camera.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      renderer.dispose()
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement)
      }
    }
  }, [])

  useEffect(() => {
    if (!sceneRef.current || !modelData) return

    // Remove previous mesh
    if (meshRef.current) {
      sceneRef.current.remove(meshRef.current)
      if (meshRef.current instanceof THREE.Mesh) {
        meshRef.current.geometry.dispose()
        if (Array.isArray(meshRef.current.material)) {
          meshRef.current.material.forEach(m => m.dispose())
        } else if (meshRef.current.material) {
          meshRef.current.material.dispose()
        }
      }
      meshRef.current = null
    }

    // Decode base64 and load STL
    try {
      const binary = atob(modelData)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      const arrayBuffer = bytes.buffer

      const loader = new STLLoader()
      const geometry = loader.parse(arrayBuffer)

      // Create mesh with material that shows depth well
      const material = new THREE.MeshStandardMaterial({
        color: 0x2196f3,
        metalness: 0.1,
        roughness: 0.6,
        side: THREE.DoubleSide
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true

      // Center the model
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      const center = new THREE.Vector3()
      box.getCenter(center)
      mesh.position.sub(center)
      mesh.position.y += (box.max.y - box.min.y) / 2

      sceneRef.current.add(mesh)
      meshRef.current = mesh

      // Adjust camera to fit model
      if (cameraRef.current && controlsRef.current) {
        const size = new THREE.Vector3()
        box.getSize(size)
        const maxDim = Math.max(size.x, size.y, size.z)
        const distance = maxDim * 2.5
        cameraRef.current.position.set(distance, distance, distance)
        controlsRef.current.target.set(0, size.y / 2, 0)
        controlsRef.current.update()
      }
    } catch (err) {
      console.error('Failed to load STL model:', err)
    }
  }, [modelData])

  return (
    <div ref={containerRef} className="w-full h-full relative">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-white bg-opacity-75">
          <div className="text-gray-500">Rendering...</div>
        </div>
      )}
      {!modelData && !loading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-gray-400">Generate a model to view it here</div>
        </div>
      )}
    </div>
  )
}
