import { ADAPTER_DEFINITIONS, type AdapterKind } from '@hfi/shared';
import { AnthropicCompatAdapter } from './anthropic-compat.js';
import { AwsQuickBridgeAdapter } from './aws-quick-bridge.js';
import { MagpieGatewayAdapter } from './magpie-gateway.js';
import { OpenAICompatAdapter } from './openai-compat.js';
import type { UpstreamAdapter } from './types.js';

const adapters: Record<AdapterKind, UpstreamAdapter> = {
  magpie_gateway: new MagpieGatewayAdapter(),
  aws_quick_bridge: new AwsQuickBridgeAdapter(),
  openai_compat: new OpenAICompatAdapter('openai_compat'),
  anthropic_compat: new AnthropicCompatAdapter(),
  gemini_compat: new OpenAICompatAdapter('gemini_compat'),
  new_api_relay: new OpenAICompatAdapter('new_api_relay'),
  cli_proxy_api: new OpenAICompatAdapter('cli_proxy_api'),
  openrouter: new OpenAICompatAdapter('openrouter'),
  litellm: new OpenAICompatAdapter('litellm'),
  custom_http: new OpenAICompatAdapter('custom_http'),
};

export function getAdapter(kind: AdapterKind): UpstreamAdapter {
  return adapters[kind] ?? adapters.custom_http;
}

export function listAdapterDefinitions() {
  return Object.values(ADAPTER_DEFINITIONS);
}
