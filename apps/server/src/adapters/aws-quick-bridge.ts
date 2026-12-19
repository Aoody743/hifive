import { HFI_ERROR_CODES } from '@hfi/shared';
import type { UpstreamAccountRecord, UpstreamProviderRecord } from '../db/store.js';
import { MagpieGatewayAdapter } from './magpie-gateway.js';
import type { ForwardContext, ForwardOutcome, ProbeOutcome, UpstreamAdapter } from './types.js';

const MAX_AWS_QUICK_BODY_BYTES = 60 * 1024;

/**
 * Standalone adapter for github.com/httpdone/magpie-aws-quick (`node bin/serve.mjs`).
 * Enforces AWS Quick's 64KB frame boundary and inherits session/effort/429 behaviors.
 */
export class AwsQuickBridgeAdapter implements UpstreamAdapter {
  readonly kind = 'aws_quick_bridge' as const;
  private delegate = new MagpieGatewayAdapter();

  async forward(
    provider: UpstreamProviderRecord,
    account: UpstreamAccountRecord,
    ctx: ForwardContext,
  ): Promise<ForwardOutcome> {
    const byteLength = Buffer.byteLength(JSON.stringify(ctx.body), 'utf8');
    if (byteLength > MAX_AWS_QUICK_BODY_BYTES) {
      return {
        ok: false,
        httpStatus: 413,
        retryable: false,
        errorCode: HFI_ERROR_CODES.PAYLOAD_TOO_LARGE,
        errorMessage: `Request size (${byteLength}B) exceeds AWS Quick 60KB safe payload limit`,
      };
    }
    return this.delegate.forward(provider, account, ctx);
  }

  listModels(provider: UpstreamProviderRecord): Promise<string[]> {
    return this.delegate.listModels(provider);
  }

  probe(provider: UpstreamProviderRecord): Promise<ProbeOutcome> {
    return this.delegate.probe(provider);
  }
}
