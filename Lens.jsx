import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import React, { useMemo, useEffect } from "react";
import { createPortal, useFrame } from "@react-three/fiber";
import * as T from "three";

// Photograph the village independently. The transparent tree, text and the
// ornaments stay in the sharp pass, without writing into the depth map.
export default function Lens({ children }) {
  const scene = useMemo(() => new T.Scene(), []);
  const lens = useMemo(() => {
    const film = new T.WebGLRenderTarget(1, 1, {
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    });
    const uniforms = {
      plate: { value: film.texture },
      depth: { value: film.depthTexture },
      pixel: { value: new T.Vector2() },
      clip: { value: new T.Vector2() },
      optics: { value: new T.Vector2() },
    };
    const image = new T.WebGLRenderTarget(1, 1, {
      depthBuffer: false,
      colorSpace: T.SRGBColorSpace,
    });
    const blur = new FullScreenQuad(
      new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: screenVertex,
        fragmentShader: aperture,
      }),
    );
    return {
      film,
      image,
      blur,
      uniforms,
      last: new T.Matrix4(),
      projection: new T.Matrix4(),
    };
  }, []);
  useEffect(
    () => () => {
      lens.film.dispose();
      lens.image.dispose();
      lens.blur.material.dispose();
      lens.blur.dispose();
    },
    [lens],
  );
  useFrame(({ camera, gl, size }) => {
    const { film, image, blur, uniforms, last, projection } = lens;
    const ratio = Math.min(gl.getPixelRatio(), 1.25, 1680 / size.width);
    const width = Math.round(size.width * ratio),
      height = Math.round(size.height * ratio);
    if (
      film.width === width &&
      film.height === height &&
      camera.matrixWorld.equals(last) &&
      camera.projectionMatrix.equals(projection)
    )
      return;
    film.setSize(width, height);
    image.setSize(width, height);
    last.copy(camera.matrixWorld);
    projection.copy(camera.projectionMatrix);
    const distance = camera.position.length();
    const push =
      1 - T.MathUtils.smoothstep(camera.position.y / distance, 0.08, 0.51);
    scene.fog.density = (0.085 + 0.22 * push) * camera.userData.zoomFactor;
    uniforms.clip.value.set(camera.near, camera.far);
    uniforms.pixel.value.set(1 / width, 1 / height);
    uniforms.optics.value.set(distance, (0.004 + 0.015 * push) * height);
    const old = gl.getRenderTarget();
    // Both the village and its blur are static once the camera settles.
    try {
      gl.setRenderTarget(film);
      gl.render(scene, camera);
      gl.setRenderTarget(image);
      blur.render(gl);
    } finally {
      gl.setRenderTarget(old);
    }
  }, -1);
  return (
    <>
      {createPortal(children, scene)}
      <mesh frustumCulled={false} renderOrder={-10}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          uniforms={{ picture: { value: lens.image.texture } }}
          transparent
          depthTest={false}
          depthWrite={false}
          vertexShader={screenVertex}
          fragmentShader={`varying vec2 st;uniform sampler2D picture;
        void main(){
          gl_FragColor=texture2D(picture,st);
          #include <colorspace_fragment>
          // Grade the town in display space without attenuating the tree.
          vec2 offset=st-.5;
          float vignette=1.-.5*smoothstep(.04,.45,dot(offset,offset));
          gl_FragColor.rgb*=vignette*vec3(.285,.29,.34);

        }`}
        />
      </mesh>
    </>
  );
}
const screenVertex = `varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const aperture = `
   varying vec2 st;
   uniform sampler2D plate,depth;
   uniform vec2 pixel,clip;
   uniform vec2 optics;
   void main(){
     float z=texture2D(depth,st).x;
     float distance=clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
     float coc=clamp(abs(1.-optics.x/distance)*optics.y,0.,11.);
     float lod=max(0.,log2(max(1.,coc*.64)));
     vec4 color=textureLod(plate,st,lod);
     if(coc>.25){
       // Eight samples around a circular aperture, in linear light.
       vec2 dir=vec2(1.,0.);
       for(int i=0;i<8;i++){
         color+=textureLod(plate,st+dir*pixel*coc*.68,lod);
         dir=mat2(.707107,.707107,-.707107,.707107)*dir;
       }
       color/=9.;
     }
     gl_FragColor=vec4(color.rgb/max(color.a,.001),color.a);
     #include <colorspace_fragment>
   }`;
