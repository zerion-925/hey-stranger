declare module "*.md?guide" {
  const guide: { markup: string; source: string };
  export default guide;
}
declare module "*?examples" {
  const examples: {
    name: string;
    label: string;
    tokens: { content: string; color: string; offset: number }[];
  }[];
  export default examples;
}
