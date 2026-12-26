import { Mesh, NearestFilter, Scene, ShaderMaterial, WebGLRenderTarget } from "three";
import type { OrthographicCamera, PlaneGeometry, Vector2, WebGLRenderer } from "three";
import { FLAT, OVER } from "./blending";

const vertexShader = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** The darkness, less the light there is. */
const darkFragment = /* glsl */ `
uniform sampler2D uLight;
uniform float uDark;
void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, uDark * (1.0 - texelFetch(uLight, ivec2(gl_FragCoord.xy), 0).a));
}`;

/** The lamps' colours. */
const washFragment = /* glsl */ `
uniform sampler2D uWash;
void main() {
  gl_FragColor = texelFetch(uWash, ivec2(gl_FragCoord.xy), 0);
}`;

/**
 * What all the lamps shine on the view: how much light reaches each pixel, and
 * their colours there. Both are gathered at once, as working out what's in a
 * lamp's way is slow, then laid over the view, each at its place in the stack.
 */
export default class Shone {
  /** What shines, each drawing its light, then its colour. */
  readonly from = new Scene();
  /** The lamps' colours, washed over what they light. */
  readonly wash: Mesh<PlaneGeometry, ShaderMaterial>;
  /** The darkness, with the light cut out of it. */
  readonly dark: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly target = new WebGLRenderTarget(1, 1, {
    count: 2,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  private readonly uDark = { value: 0 };

  constructor(quad: PlaneGeometry) {
    const [light, wash] = this.target.textures;
    const program = { ...FLAT, ...OVER, vertexShader };
    this.wash = new Mesh(
      quad,
      new ShaderMaterial({
        ...program,
        uniforms: { uWash: { value: wash } },
        fragmentShader: washFragment,
      }),
    );
    this.dark = new Mesh(
      quad,
      new ShaderMaterial({
        ...program,
        uniforms: { uLight: { value: light }, uDark: this.uDark },
        fragmentShader: darkFragment,
      }),
    );
  }

  /** Gather what shines, over a view `pixels` big that's `dark` where nothing does. */
  gather(
    renderer: WebGLRenderer,
    camera: OrthographicCamera,
    { pixels, dark }: { pixels: Vector2; dark: number },
  ) {
    this.uDark.value = dark;
    const { right: width, bottom } = camera;
    for (const mesh of [this.wash, this.dark]) {
      mesh.position.set(width / 2, bottom / 2, 0);
      mesh.scale.set(width, -bottom, 1);
    }
    this.target.setSize(pixels.x, pixels.y);
    renderer.setClearColor(0x00_00_00, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.from, camera);
  }

  dispose() {
    this.target.dispose();
    this.wash.material.dispose();
    this.dark.material.dispose();
  }
}
