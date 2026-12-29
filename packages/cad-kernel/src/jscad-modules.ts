declare module '@jscad/stl-serializer' {
  const serializer: {
    serialize(options: { binary?: boolean }, ...objects: unknown[]): string | string[] | ArrayBuffer[];
  };
  export default serializer;
}

declare module '@jscad/obj-serializer' {
  const serializer: {
    serialize(options: { triangulate?: boolean }, ...objects: unknown[]): string | string[];
  };
  export default serializer;
}
