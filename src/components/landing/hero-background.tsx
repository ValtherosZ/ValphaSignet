import { useRef, useMemo } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import * as THREE from "three"

function WaveMesh() {
  const meshRef = useRef<THREE.Mesh>(null!)
  const materialRef = useRef<THREE.ShaderMaterial>(null!)

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor1: { value: new THREE.Color("#10B981") },
      uColor2: { value: new THREE.Color("#F59E0B") },
    }),
    [],
  )

  useFrame((state) => {
    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime
    }
  })

  return (
    <mesh ref={meshRef} rotation={[-0.4, 0, 0]} position={[0, 0.2, 0]}>
      <planeGeometry args={[6, 4, 64, 64]} />
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        transparent
        vertexShader={`
          uniform float uTime;
          varying vec2 vUv;
          varying float vElevation;
          void main() {
            vUv = uv;
            vec3 pos = position;
            float wave1 = sin(pos.x * 1.5 + uTime * 0.4) * 0.15;
            float wave2 = sin(pos.y * 2.0 + uTime * 0.3) * 0.1;
            float wave3 = sin((pos.x + pos.y) * 1.0 + uTime * 0.5) * 0.08;
            pos.z += wave1 + wave2 + wave3;
            vElevation = pos.z;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `}
        fragmentShader={`
          uniform vec3 uColor1;
          uniform vec3 uColor2;
          uniform float uTime;
          varying vec2 vUv;
          varying float vElevation;
          void main() {
            float mixFactor = (vElevation + 0.3) / 0.6;
            vec3 color = mix(uColor1, uColor2, mixFactor);
            float alpha = 0.12 + smoothstep(-0.1, 0.3, vElevation) * 0.15;
            alpha *= smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
            gl_FragColor = vec4(color, alpha);
          }
        `}
      />
    </mesh>
  )
}

export function HeroBackground() {
  return (
    <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 3], fov: 50 }}
        frameloop="always"
        style={{ background: "transparent" }}
        gl={{ alpha: true, antialias: false }}
      >
        <WaveMesh />
      </Canvas>
    </div>
  )
}
