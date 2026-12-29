export class ModelLoadError extends Error {
  constructor(modelName: string, cause: unknown) {
    super(`The ${modelName} model could not load.`, { cause });
  }
}
