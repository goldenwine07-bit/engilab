import type { ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { Grid, OrbitControls } from '@react-three/drei'

export interface Scene3DProps {
  /** Elementos tridimensionais (malhas, luzes, grupos) renderizados dentro da cena. */
  children: ReactNode
  /** Altura do canvas em píxeis CSS. */
  height?: number
  /** Posição inicial da câmara. */
  cameraPosition?: [number, number, number]
  /** Cor de fundo da cena. */
  background?: string
  /** Mostra a grelha do chão. */
  showGrid?: boolean
  /** Rótulo acessível para o canvas. */
  ariaLabel?: string
  className?: string
}

/**
 * @engilab/simulation-3d
 * Envoltório reutilizável para cenas Three.js com React Three Fiber:
 * câmara em perspectiva, iluminação equilibrada, grelha e controlos de órbita.
 */
export function Scene3D({
  children,
  height = 340,
  cameraPosition = [5, 4, 7],
  background = '#0f172a',
  showGrid = true,
  ariaLabel = 'Visualização tridimensional interactiva',
  className,
}: Scene3DProps) {
  return (
    <div
      className={className}
      style={{ height, width: '100%', borderRadius: 16, overflow: 'hidden' }}
      role="img"
      aria-label={ariaLabel}
    >
      <Canvas camera={{ position: cameraPosition, fov: 42 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <color attach="background" args={[background]} />
        <ambientLight intensity={0.65} />
        <directionalLight position={[6, 10, 6]} intensity={1.7} />
        <directionalLight position={[-6, 5, -4]} intensity={0.55} color="#34d399" />
        <pointLight position={[0, 2, 6]} intensity={0.5} color="#93c5fd" />
        {showGrid && (
          <Grid
            position={[0, -1.5, 0]}
            args={[24, 24]}
            cellColor="#1e293b"
            sectionColor="#334155"
            fadeDistance={32}
            infiniteGrid
          />
        )}
        <OrbitControls enablePan={false} minDistance={3} maxDistance={18} makeDefault />
        {children}
      </Canvas>
    </div>
  )
}
