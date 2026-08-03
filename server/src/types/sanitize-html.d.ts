declare module 'sanitize-html' {
  type TransformTags =
    | {
        [tagName: string]:
          | string
          | ((
              tagName: string,
              attribs: Record<string, string>,
            ) => {
              tagName: string;
              attribs: Record<string, string>;
            });
      }
    | undefined;

  export interface IOptions {
    allowedTags?: string[];
    allowedAttributes?: Record<string, string[]>;
    allowedSchemes?: string[];
    allowedSchemesAppliedToAttributes?: string[];
    allowProtocolRelative?: boolean;
    transformTags?: TransformTags;
  }

  export function simpleTransform(
    newTagName: string,
    newAttribs?: Record<string, string>,
  ): (tagName: string, attribs: Record<string, string>) => {
    tagName: string;
    attribs: Record<string, string>;
  };

  export default function sanitizeHtml(
    dirty: string,
    options?: IOptions,
  ): string;
}
