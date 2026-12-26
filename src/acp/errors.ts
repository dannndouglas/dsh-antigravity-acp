import { LlmError } from '@deepseek-ai/dsh-llm';
import { RequestError } from '@agentclientprotocol/sdk';

/**
 * Raise an adapter-specific ACP failure on every supported DSH contract.
 * DSH 0.2.2-rc.2 narrowed the constructor's type to built-in codes, while its
 * runtime (like every earlier release) still accepts any non-empty code.
 * `LlmError.fromFailure` is not used because 0.2.2-rc.1 and older lack it.
 */
export function acpError(message: string, code: string): LlmError {
  return new LlmError(message, code as ConstructorParameters<typeof LlmError>[1]);
}
export function aborted(): LlmError {
  return acpError('Antigravity generation was interrupted.', 'ABORTED');
}
export function nativeToolError(message: string): LlmError {
  return acpError(
    message +
      ' If using the agy CLI, remove the command and args overrides, unset AGY_ACP_BIN and enable autoInstall to use the standalone ACP server.',
    'ACP_NATIVE_TOOLS_UNSUPPORTED',
  );
}
export function classify(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  if (error instanceof RequestError) {
    if (
      error.code === -32000 &&
      /auth|log.?in|sign.?in/i.test(error.message + JSON.stringify(error.data ?? {}))
    )
      return acpError(
        'Antigravity requires Google authorization. Send a message in DSH to open the official browser login.',
        'ACP_AUTH_REQUIRED',
      );
    if (error.code === -32602)
      return acpError(
        'The official ACP server rejected the request parameters or model.',
        'ACP_INVALID_PARAMS',
      );
    if (error.code === -32601)
      return acpError(
        'The official ACP server does not support the requested method. Check its version.',
        'ACP_METHOD_UNSUPPORTED',
      );
    return acpError(`Official ACP server returned JSON-RPC error ${error.code}.`, 'ACP_RPC_ERROR');
  }
  // Raw stderr, remote error messages, RPC data and causes can contain credentials.
  return acpError(
    'Connection to the official ACP server ended. Retry to reconnect.',
    'ACP_DISCONNECTED',
  );
}
