import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadFeatureFlagsWithEnv(env: Record<string, string | undefined>) {
  vi.resetModules();
  vi.unstubAllEnvs();

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      vi.stubEnv(key, '');
    } else {
      vi.stubEnv(key, value);
    }
  }

  const mod = await import('./featureFlags');
  return mod.featureFlags;
}

describe('featureFlags environment matrix', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['', '', '', true, true, true],
    ['false', '', '', false, true, true],
    ['', '0', '', true, false, true],
    ['', '', 'false', true, true, false],
  ] as const)(
    'transcription defaults and independent overrides (%s, %s, %s)',
    async (local, dense, pending, expectedLocal, expectedDense, expectedPending) => {
      const flags = await loadFeatureFlagsWithEnv({
        VITE_DESKTOP_LOCAL_DRAFT_ENABLED: local,
        VITE_DESKTOP_DENSE_TIMELINE_ENABLED: dense,
        VITE_DESKTOP_PENDING_VIRTUALIZATION_ENABLED: pending,
      });
      expect(flags.desktopLocalDraftEnabled).toBe(expectedLocal);
      expect(flags.desktopDenseTimelineEnabled).toBe(expectedDense);
      expect(flags.desktopPendingVirtualizationEnabled).toBe(expectedPending);
    },
  );

  it.each([
    ['', true],
    ['0', false],
    ['false', false],
    ['1', true],
  ] as const)('project close %s', async (value, expected) => {
    const flags = await loadFeatureFlagsWithEnv({ VITE_DESKTOP_PROJECT_CLOSE_ENABLED: value });
    expect(flags.desktopProjectCloseEnabled).toBe(expected);
  });
  it.each([
    ['', '', true],
    ['1', '0', false],
    ['1', '1', true],
    ['0', '1', false],
  ] as const)('project layout with panels %s and layout %s', async (panels, layout, expected) => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_FIELDWORK_PANELS_ENABLED: panels,
      VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED: layout,
      VITE_DESKTOP_PARTICIPANTS_ENABLED: '',
      VITE_DESKTOP_INTERLOCUTORS_ENABLED: '',
      VITE_DESKTOP_LAYER_RECORDS_ENABLED: '',
      VITE_DESKTOP_DISTRIBUTION_ONLINE_ENABLED: '',
    });
    expect(flags.desktopProjectInfoLayoutEnabled).toBe(expected);
    expect(flags.desktopParticipantsEnabled).toBe(expected);
    expect(flags.desktopInterlocutorsEnabled).toBe(expected);
    expect(flags.desktopDistributionOnlineEnabled).toBe(expected);
  });
  it.each(['0', 'false'])('keeps the participant directory read-only for %s', async (value) => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_FIELDWORK_PANELS_ENABLED: '1',
      VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED: '1',
      VITE_DESKTOP_PARTICIPANTS_ENABLED: value,
      VITE_DESKTOP_INTERLOCUTORS_ENABLED: '1',
    });
    expect(flags.desktopParticipantsEnabled).toBe(false);
    expect(flags.desktopInterlocutorsEnabled).toBe(false);
  });
  it.each([
    ['', '', '', '', true, true, true],
    ['false', '1', '', '', false, true, true],
    ['', '0', '', '', false, true, true],
    ['', '', 'false', '', true, false, true],
    ['', '', '', '0', true, true, false],
  ] as const)(
    'transcription defaults and overrides %s/%s/%s/%s',
    async (people, layers, batch, text, expectedPeople, expectedBatch, expectedText) => {
      const flags = await loadFeatureFlagsWithEnv({
        VITE_DESKTOP_FIELDWORK_PANELS_ENABLED: '',
        VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED: '',
        VITE_DESKTOP_PARTICIPANTS_ENABLED: '',
        VITE_DESKTOP_INTERLOCUTORS_ENABLED: people,
        VITE_DESKTOP_LAYER_RECORDS_ENABLED: layers,
        VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED: batch,
        VITE_DESKTOP_TEXT_LANGUAGES_ENABLED: text,
      });
      expect(flags.desktopInterlocutorsEnabled).toBe(expectedPeople);
      expect(flags.desktopTranscriptionBatchEditingEnabled).toBe(expectedBatch);
      expect(flags.desktopTextLanguagesEnabled).toBe(expectedText);
    },
  );
  it('keeps the distribution opt-out in the new workspace', async () => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_PROJECT_INFO_LAYOUT_ENABLED: '1',
      VITE_DESKTOP_DISTRIBUTION_ONLINE_ENABLED: '0',
    });
    expect(flags.desktopDistributionOnlineEnabled).toBe(false);
  });
  it.each([
    ['', '', true, true],
    ['0', '', false, false],
    ['false', '1', false, true],
    ['1', '0', true, true],
  ] as const)('fieldwork %s and project tabs %s', async (panels, tabs, fieldwork, tabbed) => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_FIELDWORK_PANELS_ENABLED: panels,
      VITE_DESKTOP_PROJECT_INFO_TABS_ENABLED: tabs,
      VITE_DESKTOP_DISTRIBUTION_ONLINE_ENABLED: '',
    });
    expect(flags.desktopFieldworkPanelsEnabled).toBe(fieldwork);
    expect(flags.desktopProjectInfoTabsEnabled).toBe(tabbed);
    expect(flags.desktopDistributionOnlineEnabled).toBe(fieldwork);
  });

  it.each([
    ['', true],
    ['true', true],
    ['false', false],
  ] as const)(
    'uses desktop help setting %s with expected visibility %s',
    async (value, enabled) => {
      const flags = await loadFeatureFlagsWithEnv({ VITE_DESKTOP_HELP_ENABLED: value });
      expect(flags.desktopHelpEnabled).toBe(enabled);
    },
  );

  it.each([
    ['', true],
    ['true', true],
    ['false', false],
    ['0', false],
  ] as const)(
    'uses desktop layer records setting %s with visibility %s',
    async (value, enabled) => {
      const flags = await loadFeatureFlagsWithEnv({
        MODE: 'production',
        VITE_DESKTOP_LAYER_RECORDS_ENABLED: value,
      });
      expect(flags.desktopLayerRecordsEnabled).toBe(enabled);
    },
  );

  it.each([
    ['', true],
    ['true', true],
    ['false', false],
    ['0', false],
  ] as const)('uses desktop history setting %s with visibility %s', async (value, enabled) => {
    const flags = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED: value,
    });
    expect(flags.desktopOperationHistoryV1Enabled).toBe(enabled);
  });

  it('enables sandbox/quota/auto-retry by default in dogfood and staging', async () => {
    const dogfood = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'dogfood',
      VITE_AI_BACKGROUND_TOOL_SANDBOX_ENABLED: undefined,
      VITE_AI_BACKGROUND_MEMORY_SESSION_WRITE_QUOTA_ENABLED: undefined,
      VITE_AI_TOOL_CALL_EXECUTOR_AUTO_RETRY_ENABLED: undefined,
    });

    expect(dogfood.aiBackgroundToolSandboxEnabled).toBe(true);
    expect(dogfood.aiBackgroundMemorySessionWriteQuotaEnabled).toBe(true);
    expect(dogfood.aiToolCallExecutorAutoRetryEnabled).toBe(true);

    const staging = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'staging',
      VITE_AI_BACKGROUND_TOOL_SANDBOX_ENABLED: undefined,
      VITE_AI_BACKGROUND_MEMORY_SESSION_WRITE_QUOTA_ENABLED: undefined,
      VITE_AI_TOOL_CALL_EXECUTOR_AUTO_RETRY_ENABLED: undefined,
    });

    expect(staging.aiBackgroundToolSandboxEnabled).toBe(true);
    expect(staging.aiBackgroundMemorySessionWriteQuotaEnabled).toBe(true);
    expect(staging.aiToolCallExecutorAutoRetryEnabled).toBe(true);
  });

  it('keeps sandbox/quota/auto-retry disabled by default in prod and local', async () => {
    const prod = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'production',
      VITE_AI_BACKGROUND_TOOL_SANDBOX_ENABLED: undefined,
      VITE_AI_BACKGROUND_MEMORY_SESSION_WRITE_QUOTA_ENABLED: undefined,
      VITE_AI_TOOL_CALL_EXECUTOR_AUTO_RETRY_ENABLED: undefined,
    });

    expect(prod.aiBackgroundToolSandboxEnabled).toBe(false);
    expect(prod.aiBackgroundMemorySessionWriteQuotaEnabled).toBe(false);
    expect(prod.aiToolCallExecutorAutoRetryEnabled).toBe(false);

    const local = await loadFeatureFlagsWithEnv({
      MODE: 'development',
      VITE_M5_OBSERVABILITY_ENV: undefined,
      VITE_AI_BACKGROUND_TOOL_SANDBOX_ENABLED: undefined,
      VITE_AI_BACKGROUND_MEMORY_SESSION_WRITE_QUOTA_ENABLED: undefined,
      VITE_AI_TOOL_CALL_EXECUTOR_AUTO_RETRY_ENABLED: undefined,
    });

    expect(local.aiBackgroundToolSandboxEnabled).toBe(false);
    expect(local.aiBackgroundMemorySessionWriteQuotaEnabled).toBe(false);
    expect(local.aiToolCallExecutorAutoRetryEnabled).toBe(false);
  });

  it('enables agent-loop reliability flags by default in dogfood and staging', async () => {
    const dogfood = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'dogfood',
      VITE_AI_AGENT_LOOP_CLOSED_LOOP_REPLANNING_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_TOOL_RESULT_QUALITY_GATE_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_CONTEXT_BUDGET_RECALCULATION_ENABLED: undefined,
      VITE_AI_TOOL_WRITE_GATE_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_TOOL_RESULT_COMPACTION_ENABLED: undefined,
    });

    expect(dogfood.aiAgentLoopClosedLoopReplanningEnabled).toBe(true);
    expect(dogfood.aiAgentLoopToolResultQualityGateEnabled).toBe(true);
    expect(dogfood.aiAgentLoopContextBudgetRecalculationEnabled).toBe(true);
    expect(dogfood.aiToolWriteGateEnabled).toBe(true);
    expect(dogfood.aiAgentLoopToolResultCompactionEnabled).toBe(true);

    const prod = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'production',
      VITE_AI_AGENT_LOOP_CLOSED_LOOP_REPLANNING_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_TOOL_RESULT_QUALITY_GATE_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_CONTEXT_BUDGET_RECALCULATION_ENABLED: undefined,
      VITE_AI_TOOL_WRITE_GATE_ENABLED: undefined,
      VITE_AI_AGENT_LOOP_TOOL_RESULT_COMPACTION_ENABLED: undefined,
    });

    expect(prod.aiAgentLoopClosedLoopReplanningEnabled).toBe(true);
    expect(prod.aiAgentLoopToolResultQualityGateEnabled).toBe(true);
    expect(prod.aiAgentLoopContextBudgetRecalculationEnabled).toBe(true);
    expect(prod.aiToolWriteGateEnabled).toBe(false);
    expect(prod.aiAgentLoopToolResultCompactionEnabled).toBe(true);
    expect(prod.aiAgentLoopEffortScalingEnabled).toBe(false);
    expect(dogfood.aiAgentLoopEffortScalingEnabled).toBe(false);
    expect(prod.aiAgentUiPreviewEnabled).toBe(false);
    expect(dogfood.aiAgentUiPreviewEnabled).toBe(false);
    expect(prod.aiSemanticGuardEnabled).toBe(true);
    expect(dogfood.aiSemanticGuardEnabled).toBe(true);
    expect(prod.aiExternalMcpTrustEnabled).toBe(false);
    expect(dogfood.aiExternalMcpTrustEnabled).toBe(false);
    expect(prod.aiMcpResourcesArtifactsEnabled).toBe(false);
    expect(dogfood.aiMcpResourcesArtifactsEnabled).toBe(false);
    expect(prod.aiExternalMcpHttpClientEnabled).toBe(false);
    expect(dogfood.aiExternalMcpHttpClientEnabled).toBe(false);
    expect(prod.aiExternalMcpSendTurnEnabled).toBe(false);
    expect(dogfood.aiExternalMcpSendTurnEnabled).toBe(false);
    expect(prod.aiExternalMcpProviderAdaptersEnabled).toBe(false);
    expect(dogfood.aiExternalMcpProviderAdaptersEnabled).toBe(false);
    expect(prod.corpusAnalysisQueryToolsEnabled).toBe(false);
    expect(dogfood.corpusAnalysisQueryToolsEnabled).toBe(false);
    expect(prod.corpusAnalysisReportEnabled).toBe(false);
    expect(dogfood.corpusAnalysisReportEnabled).toBe(false);
    expect(prod.corpusExternalEvidenceEnabled).toBe(false);
    expect(dogfood.corpusExternalEvidenceEnabled).toBe(false);
    expect(prod.annotationPageEnabled).toBe(true);
    expect(dogfood.annotationPageEnabled).toBe(true);
    expect(prod.corpusLibraryPageEnabled).toBe(true);
    expect(dogfood.corpusLibraryPageEnabled).toBe(true);
    expect(prod.lexiconAttachmentsEnabled).toBe(false);
    expect(dogfood.lexiconAttachmentsEnabled).toBe(false);
    expect(prod.sqliteStoragePortEnabled).toBe(false);
    expect(dogfood.sqliteStoragePortEnabled).toBe(false);
  });

  it('respects explicit env overrides over matrix defaults', async () => {
    const flags = await loadFeatureFlagsWithEnv({
      MODE: 'production',
      VITE_M5_OBSERVABILITY_ENV: 'staging',
      VITE_AI_BACKGROUND_TOOL_SANDBOX_ENABLED: 'false',
      VITE_AI_BACKGROUND_MEMORY_SESSION_WRITE_QUOTA_ENABLED: '0',
      VITE_AI_TOOL_CALL_EXECUTOR_AUTO_RETRY_ENABLED: 'false',
      VITE_AI_AGENT_LOOP_EFFORT_SCALING_ENABLED: 'true',
      VITE_AI_AGENT_UI_PREVIEW_ENABLED: 'true',
      VITE_AI_SEMANTIC_GUARD_ENABLED: 'false',
      VITE_AI_EXTERNAL_MCP_TRUST_ENABLED: 'true',
      VITE_AI_MCP_RESOURCES_ARTIFACTS_ENABLED: 'true',
      VITE_AI_EXTERNAL_MCP_HTTP_CLIENT_ENABLED: 'true',
      VITE_AI_EXTERNAL_MCP_SEND_TURN_ENABLED: 'true',
      VITE_AI_EXTERNAL_MCP_PROVIDER_ADAPTERS_ENABLED: 'true',
      VITE_CORPUS_ANALYSIS_QUERY_TOOLS_ENABLED: 'true',
      VITE_CORPUS_ANALYSIS_REPORT_ENABLED: 'true',
      VITE_CORPUS_EXTERNAL_EVIDENCE_ENABLED: 'true',
      VITE_ANNOTATION_PAGE_ENABLED: 'false',
      VITE_CORPUS_LIBRARY_PAGE_ENABLED: 'false',
      VITE_LEXICON_ATTACHMENTS_ENABLED: 'true',
      VITE_SQLITE_STORAGE_PORT_ENABLED: '1',
    });

    expect(flags.aiBackgroundToolSandboxEnabled).toBe(false);
    expect(flags.aiBackgroundMemorySessionWriteQuotaEnabled).toBe(false);
    expect(flags.aiToolCallExecutorAutoRetryEnabled).toBe(false);
    expect(flags.aiAgentLoopEffortScalingEnabled).toBe(true);
    expect(flags.aiAgentUiPreviewEnabled).toBe(true);
    expect(flags.aiSemanticGuardEnabled).toBe(false);
    expect(flags.aiExternalMcpTrustEnabled).toBe(true);
    expect(flags.aiMcpResourcesArtifactsEnabled).toBe(true);
    expect(flags.aiExternalMcpHttpClientEnabled).toBe(true);
    expect(flags.aiExternalMcpSendTurnEnabled).toBe(true);
    expect(flags.aiExternalMcpProviderAdaptersEnabled).toBe(true);
    expect(flags.corpusAnalysisQueryToolsEnabled).toBe(true);
    expect(flags.corpusAnalysisReportEnabled).toBe(true);
    expect(flags.corpusExternalEvidenceEnabled).toBe(true);
    expect(flags.annotationPageEnabled).toBe(false);
    expect(flags.corpusLibraryPageEnabled).toBe(false);
    expect(flags.lexiconAttachmentsEnabled).toBe(true);
    expect(flags.sqliteStoragePortEnabled).toBe(true);
  });
});

describe('desktop project close and synchronized video', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['', '', true, true],
    ['0', '', false, true],
    ['', 'false', true, false],
    ['false', '0', false, false],
  ] as const)('close %s and sync %s', async (close, sync, canClose, canSync) => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_PROJECT_CLOSE_ENABLED: close,
      VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED: sync,
      VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED: '',
    });
    expect(flags.desktopProjectCloseEnabled).toBe(canClose);
    expect(flags.desktopVideoSyncV1Enabled).toBe(canSync);
    expect(flags.desktopVideoAnnotationEnabled).toBe(false);
  });

  it.each([
    ['', '', '', true, true, false],
    ['0', '', '', false, false, false],
    ['true', '', '', true, true, true],
    ['', 'false', '', false, true, false],
    ['', '', '0', true, false, false],
    ['0', '1', '', true, false, false],
    ['1', '', 'false', true, false, true],
  ] as const)(
    'legacy %s, silent %s, frames %s',
    async (legacy, silent, frames, create, step, proxy) => {
      const flags = await loadFeatureFlagsWithEnv({
        VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED: legacy,
        VITE_DESKTOP_SILENT_VIDEO_ENABLED: silent,
        VITE_DESKTOP_VIDEO_FRAMES_ENABLED: frames,
      });
      expect(flags.desktopSilentVideoEnabled).toBe(create);
      expect(flags.desktopVideoFramesEnabled).toBe(step);
      expect(flags.desktopVideoAnnotationEnabled).toBe(proxy);
    },
  );

  it.each([
    ['', false],
    ['0', false],
    ['false', false],
    ['1', true],
  ] as const)('asset import fields %s', async (value, expected) => {
    const flags = await loadFeatureFlagsWithEnv({
      VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED: value,
      VITE_DESKTOP_ASSET_NAMING_ENABLED: value,
    });
    expect(flags.desktopAssetImportFieldsEnabled).toBe(expected);
    expect(flags.desktopAssetNamingEnabled).toBe(expected);
  });

  it.each([
    ['', false],
    ['false', false],
    ['1', true],
  ] as const)('language display %s', async (value, expected) => {
    const flags = await loadFeatureFlagsWithEnv({ VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED: value });
    expect(flags.desktopLanguageDisplayEnabled).toBe(expected);
  });
});
