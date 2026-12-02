import { Type, Static } from '@sinclair/typebox';

export const ExportFormatSchema = Type.Union([
  Type.Literal('csv'),
  Type.Literal('json'),
  Type.Literal('bibtex'),
  Type.Literal('vectors'),
]);

export type ExportFormat = Static<typeof ExportFormatSchema>;

export const ExportBodySchema = Type.Object({
  format: ExportFormatSchema,
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 1000, default: 100 })),
});

export type ExportBody = Static<typeof ExportBodySchema>;
