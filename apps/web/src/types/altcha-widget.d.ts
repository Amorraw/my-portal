// JSX typing for the <altcha-widget> custom element registered by `import "altcha"`
// (see pages/public/Contact.tsx). The published package's own React typings live
// under a path its package.json "exports" map doesn't expose, so this is a small
// local declaration covering only the attributes Contact.tsx actually sets.
import "react";

declare module "react/jsx-runtime" {
  namespace JSX {
    interface IntrinsicElements {
      "altcha-widget": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        challenge?: string;
        style?: React.CSSProperties;
      };
    }
  }
}
