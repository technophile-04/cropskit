declare module "*.css";
declare module "*.webp?inline" {
  const dataUri: string;
  export default dataUri;
}
