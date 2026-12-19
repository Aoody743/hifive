export const DEFAULT_PLATFORM_NAME = 'HiFive';

export const ROLES = ['super_admin', 'admin', 'user'] as const;
export type UserRole = (typeof ROLES)[number];

export const ADAPTER_KINDS = [
  'magpie_gateway',
  'aws_quick_bridge',
  'openai_compat',
  'anthropic_compat',
  'gemini_compat',
  'new_api_relay',
  'cli_proxy_api',
  'openrouter',
  'litellm',
  'custom_http',
] as const;

export type AdapterKind = (typeof ADAPTER_KINDS)[number];

export interface AdapterDefinition {
  kind: AdapterKind;
  label: string;
  category: 'magpie' | 'official' | 'relay';
  defaultBaseUrl: string;
  defaultAdminUrl?: string;
  defaultMaxConcurrency: number;
  protocols: Array<'openai_chat' | 'openai_responses' | 'anthropic_messages'>;
  description: string;
  highlights: string[];
}

export const ADAPTER_DEFINITIONS: Record<AdapterKind, AdapterDefinition> = {
  magpie_gateway: {
    kind: 'magpie_gateway',
    label: 'Magpie Gateway',
    category: 'magpie',
    defaultBaseUrl: 'http://127.0.0.1:3425/v1',
    defaultAdminUrl: 'http://127.0.0.1:3430',
    defaultMaxConcurrency: 2,
    protocols: ['openai_chat', 'openai_responses', 'anthropic_messages'],
    description: 'Linux headless or macOS Magpie gateway backing AWS Quick and plugin pools.',
    highlights: [
      'Passes x-magpie-session for AWS Quick 3-tier thread reuse',
      'Forwards X-Magpie-Effort & reasoning_effort',
      'Parses 429 Retry-After for instant account cooldown & failover',
    ],
  },
  aws_quick_bridge: {
    kind: 'aws_quick_bridge',
    label: 'AWS Quick Bridge (Standalone)',
    category: 'magpie',
    defaultBaseUrl: 'http://127.0.0.1:3426/v1',
    defaultMaxConcurrency: 2,
    protocols: ['openai_chat', 'openai_responses', 'anthropic_messages'],
    description: 'Standalone magpie-aws-quick Node serve.mjs bridge with strict 2-slot concurrency.',
    highlights: [
      'Enforces maxConcurrency=2 per account',
      'Supports fast / balanced / smart / advanced mode presets',
      'Guards 64KB upstream frame ceiling with 413 no-retry',
    ],
  },
  openai_compat: {
    kind: 'openai_compat',
    label: 'OpenAI / Azure OpenAI',
    category: 'official',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultMaxConcurrency: 32,
    protocols: ['openai_chat', 'openai_responses'],
    description: 'Standard OpenAI Chat Completions and Responses API upstream.',
    highlights: ['Bearer token auth', 'Native SSE stream_options.include_usage'],
  },
  anthropic_compat: {
    kind: 'anthropic_compat',
    label: 'Anthropic Messages',
    category: 'official',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultMaxConcurrency: 24,
    protocols: ['anthropic_messages'],
    description: 'Direct Anthropic /v1/messages endpoint for Claude Code and thinking blocks.',
    highlights: ['x-api-key & anthropic-version headers', 'Native content_block_delta streaming'],
  },
  gemini_compat: {
    kind: 'gemini_compat',
    label: 'Google Gemini (OpenAI Compat)',
    category: 'official',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultMaxConcurrency: 32,
    protocols: ['openai_chat'],
    description: 'Gemini OpenAI-compatible chat endpoint.',
    highlights: ['Bearer API key', 'Long-context reasoning pass-through'],
  },
  new_api_relay: {
    kind: 'new_api_relay',
    label: 'New-API / One-API Relay',
    category: 'relay',
    defaultBaseUrl: 'http://127.0.0.1:3000/v1',
    defaultMaxConcurrency: 20,
    protocols: ['openai_chat', 'anthropic_messages'],
    description: 'Compatible with New-API, One-API, and One-Hub aggregation relays.',
    highlights: ['/v1/models auto-discovery', 'Multi-channel backup failover'],
  },
  cli_proxy_api: {
    kind: 'cli_proxy_api',
    label: 'CLIProxyAPI / CCR',
    category: 'relay',
    defaultBaseUrl: 'http://127.0.0.1:8317/v1',
    defaultMaxConcurrency: 8,
    protocols: ['openai_chat', 'anthropic_messages', 'openai_responses'],
    description: 'Subscription CLI reverse proxy such as CLIProxyAPI or Claude Code Router.',
    highlights: ['Multi-protocol relay', 'Low-concurrency pool protection'],
  },
  openrouter: {
    kind: 'openrouter',
    label: 'OpenRouter',
    category: 'relay',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultMaxConcurrency: 32,
    protocols: ['openai_chat'],
    description: 'OpenRouter upstream with optional HTTP-Referer and X-Title attribution headers.',
    highlights: ['100+ fallback models', 'Header attribution support'],
  },
  litellm: {
    kind: 'litellm',
    label: 'LiteLLM Proxy',
    category: 'relay',
    defaultBaseUrl: 'http://127.0.0.1:4000/v1',
    defaultMaxConcurrency: 32,
    protocols: ['openai_chat', 'anthropic_messages'],
    description: 'Self-hosted LiteLLM gateway upstream.',
    highlights: ['Unified enterprise proxy bridge', 'Bearer master key'],
  },
  custom_http: {
    kind: 'custom_http',
    label: 'Custom HTTP Proxy',
    category: 'relay',
    defaultBaseUrl: 'http://127.0.0.1:8080/v1',
    defaultMaxConcurrency: 10,
    protocols: ['openai_chat', 'openai_responses', 'anthropic_messages'],
    description: 'Custom reverse proxy with user-defined headers and path mapping.',
    highlights: ['Custom auth header & body overrides'],
  },
};

export const HFI_ERROR_CODES = {
  INVALID_API_KEY: 'hfi_invalid_api_key',
  INSUFFICIENT_QUOTA: 'hfi_insufficient_quota',
  KEY_RPM_EXCEEDED: 'hfi_key_rpm_exceeded',
  KEY_TPM_EXCEEDED: 'hfi_key_tpm_exceeded',
  MODEL_NOT_ALLOWED: 'hfi_model_not_allowed',
  PAYLOAD_TOO_LARGE: 'hfi_payload_too_large',
  UPSTREAM_EXHAUSTED: 'hfi_upstream_exhausted',
  UPSTREAM_BAD_GATEWAY: 'hfi_upstream_bad_gateway',
  NO_HEALTHY_UPSTREAM: 'hfi_no_healthy_upstream',
  UNAUTHORIZED: 'hfi_unauthorized',
  FORBIDDEN: 'hfi_forbidden',
  VALIDATION_ERROR: 'hfi_validation_error',
  MAIL_COOLDOWN: 'hfi_mail_cooldown',
  INVALID_OTP: 'hfi_invalid_otp',
  REGISTRATION_DISABLED: 'hfi_registration_disabled',
} as const;

export const EMAIL_TEMPLATE_KEYS = [
  'verify_register',
  'reset_password',
  'security_alert',
  'quota_alert',
  'smtp_test',
] as const;

export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];

export interface DefaultVirtualModelSeed {
  publicModelId: string;
  displayName: string;
  upstreamModelId: string;
  inputPricePer1m: number;
  outputPricePer1m: number;
  cacheReadPricePer1m: number;
  cacheWritePricePer1m: number;
  contextWindow: number;
  capabilities: string[];
  description: string;
}

export const DEFAULT_AWS_QUICK_MODELS: DefaultVirtualModelSeed[] = [
  {
    publicModelId: 'hfi-fast',
    displayName: `${DEFAULT_PLATFORM_NAME} Fast (AWS Quick)`,
    upstreamModelId: 'fast',
    inputPricePer1m: 0.8,
    outputPricePer1m: 3.2,
    cacheReadPricePer1m: 0.08,
    cacheWritePricePer1m: 1.0,
    contextWindow: 200000,
    capabilities: ['chat', 'tools', 'streaming'],
    description: 'Fast low-latency mode mapped to Magpie / AWS Quick fast.',
  },
  {
    publicModelId: 'hfi-balanced',
    displayName: `${DEFAULT_PLATFORM_NAME} Balanced (AWS Quick)`,
    upstreamModelId: 'balanced',
    inputPricePer1m: 2.0,
    outputPricePer1m: 8.0,
    cacheReadPricePer1m: 0.2,
    cacheWritePricePer1m: 2.5,
    contextWindow: 200000,
    capabilities: ['chat', 'tools', 'reasoning', 'streaming'],
    description: 'Daily coding & chat tier mapped to AWS Quick balanced.',
  },
  {
    publicModelId: 'hfi-smart',
    displayName: `${DEFAULT_PLATFORM_NAME} Smart (AWS Quick)`,
    upstreamModelId: 'smart',
    inputPricePer1m: 3.0,
    outputPricePer1m: 15.0,
    cacheReadPricePer1m: 0.3,
    cacheWritePricePer1m: 3.75,
    contextWindow: 200000,
    capabilities: ['chat', 'tools', 'reasoning', 'streaming'],
    description: 'High-reasoning engineering model mapped to AWS Quick smart.',
  },
  {
    publicModelId: 'hfi-advanced',
    displayName: `${DEFAULT_PLATFORM_NAME} Advanced (AWS Quick)`,
    upstreamModelId: 'advanced',
    inputPricePer1m: 5.0,
    outputPricePer1m: 25.0,
    cacheReadPricePer1m: 0.5,
    cacheWritePricePer1m: 6.25,
    contextWindow: 200000,
    capabilities: ['chat', 'tools', 'reasoning', 'streaming'],
    description: 'Deep reasoning frontier tier mapped to AWS Quick advanced.',
  },
];
