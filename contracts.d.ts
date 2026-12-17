export type AnswerValue = 0 | 1 | 2 | 3 | 4;
export type FeatureName =
  | 'data_scale' | 'prediction_repetition' | 'target_quality' | 'pattern_complexity'
  | 'rule_solution' | 'generalization_need' | 'feedback_loop' | 'sql_sufficiency'
  | 'ai_pressure' | 'distribution_stability';
export type Answers = Readonly<Record<FeatureName, AnswerValue>>;
export type PartialAnswers = Partial<Record<FeatureName, AnswerValue>>;

export interface PolicyConfig {
  readonly min_target_quality: AnswerValue;
  readonly min_score: number;
  readonly baseline_cutoff: AnswerValue;
  readonly require_feedback: boolean;
  readonly review_shift: boolean;
  readonly no_feedback_value: AnswerValue;
  readonly low_stability_max: AnswerValue;
  readonly sparse_feedback_max: AnswerValue;
  readonly small_dataset_max: AnswerValue;
  readonly method_pressure_min: AnswerValue;
  readonly delayed_feedback_value: AnswerValue;
}

export interface Config {
  readonly FEATURES: readonly FeatureName[];
  readonly LABELS: Readonly<Record<FeatureName, string>>;
  readonly ANSWER_SCALE: Readonly<{min: AnswerValue; max: AnswerValue; reference: AnswerValue}>;
  readonly DEFAULT_POLICY: PolicyConfig;
  readonly POLICY_VERSION: string;
}

export interface ModelMetrics {
  readonly holdout_rows: number;
  readonly accuracy_0_5: number;
  readonly roc_auc: number;
  readonly brier: number;
  readonly positive_rate: number;
}

export interface ModelArtifact {
  readonly name: string;
  readonly version: string;
  readonly model_type: string;
  readonly training_data: string;
  readonly training_rows: number;
  readonly seed: number;
  readonly features: readonly FeatureName[];
  readonly intercept: number;
  readonly coefficients: Readonly<Record<FeatureName, number>>;
  readonly metrics: ModelMetrics;
  readonly disclosure: string;
}

export type DecisionState = 'clarify_target' | 'design_evaluation' | 'review_shift' | 'baseline_first' | 'experiment_candidate';
export type ReasonCode =
  | 'target_below_minimum' | 'no_feedback' | 'shift_with_sparse_feedback'
  | 'rules_sufficient' | 'sql_sufficient' | 'synthetic_score_below_threshold'
  | 'synthetic_score_supports_experiment';
export type WarningCode = 'small_dataset' | 'unstable_distribution' | 'method_pressure' | 'delayed_feedback';

export interface DecisionResult {
  readonly policy_version: string;
  readonly model_version: string;
  readonly effective_policy: PolicyConfig;
  readonly state: DecisionState;
  readonly eligible_for_experiment: boolean;
  readonly synthetic_score: number;
  readonly reasons: readonly ReasonCode[];
  readonly warnings: readonly WarningCode[];
}

export interface DecisionRecord {
  readonly values: Answers;
  readonly decision: DecisionResult;
  readonly title: string;
}

export interface DecisionEngine {
  readonly FEATURES: Config['FEATURES'];
  readonly POLICY_VERSION: string;
  readonly DEFAULT_POLICY: PolicyConfig;
  readonly InputValidationError: new (message: string) => TypeError;
  readonly ModelValidationError: new (message: string) => TypeError;
  readonly PolicyValidationError: new (message: string) => TypeError;
  validateValues(values: unknown): Answers;
  validateModel(model: unknown): ModelArtifact;
  validatePolicy(overrides: unknown): PolicyConfig;
  rawScore(values: unknown, model: unknown): number;
  syntheticScore(values: unknown, model: unknown): number;
  evaluate(values: unknown, model: unknown, overrides?: Partial<PolicyConfig>): DecisionResult;
}

export interface StateCopy {
  readonly status: string;
  readonly title: string;
  readonly description: string;
  readonly next: string;
}

export interface Content {
  readonly states: Readonly<Record<DecisionState, StateCopy>>;
  readonly reasons: Readonly<Record<ReasonCode, string>>;
  readonly warnings: Readonly<Record<WarningCode, string>>;
  readonly noWarnings: string;
  readonly diagnosticScope: string;
  readonly experimentScope: string;
  readonly examples: Readonly<{undefinedTarget: string; candidate: string}>;
}

export interface Contribution {
  readonly name: FeatureName;
  readonly label: string;
  readonly value: AnswerValue;
  readonly contribution: number;
}

export interface Diagnostics {
  describe(values: Answers, model: ModelArtifact, engine: DecisionEngine, config: Config): {
    reference: AnswerValue;
    referenceLogit: number;
    rawLogit: number;
    score: number;
    entries: Contribution[];
    equation: string;
  };
}

export interface UrlState {
  decode(search: string, config: Config): {
    kind: 'empty' | 'invalid' | 'partial' | 'complete';
    values: PartialAnswers;
  };
  encode(values: Answers, config: Config): string;
}

export interface Sharing {
  readonly CARD_STYLE: Readonly<{
    background: string; ink: string; accent: string; muted: string;
    margin: number; width: number; height: number; contentWidth: number; font: string;
  }>;
  formatText(record: DecisionRecord, content: Content, url: string): string;
  drawCard(canvas: HTMLCanvasElement, record: DecisionRecord, content: Content): HTMLCanvasElement;
  downloadCard(document: Document, canvas: HTMLCanvasElement, record: DecisionRecord, content: Content): void;
}

export interface ViewHandlers {
  submit(): void;
  change(): void;
  counterexample(): void;
  candidate(): void;
  copy(): Promise<void>;
  card(): void;
}

export interface View {
  readAnswers(): PartialAnswers;
  setAnswers(values: PartialAnswers): void;
  clearResult(message: string, focus?: boolean): void;
  renderDecision(record: DecisionRecord, scroll?: boolean): void;
  initialize(): void;
  bind(handlers: ViewHandlers): void;
  copied(): void;
  setExampleLabel(text: string): void;
  getCanvas(): HTMLCanvasElement;
}

export interface ViewDependencies {
  document: Document;
  config: Config;
  content: Content;
  diagnostics: Diagnostics;
  model: ModelArtifact;
  engine: DecisionEngine;
  schedule(callback: () => void, delay: number): unknown;
}

export interface ViewFactory {
  readonly COPY_FEEDBACK_MS: number;
  createView(dependencies: ViewDependencies): View;
}

export interface AppDependencies {
  document: Document;
  model: ModelArtifact;
  engine: DecisionEngine;
  config: Config;
  content: Content;
  urlState: UrlState;
  sharing: Sharing;
  view: View;
  location: Pick<Location, 'pathname' | 'search' | 'href'>;
  history: Pick<History, 'replaceState'>;
  clipboard: Pick<Clipboard, 'writeText'> | undefined;
  prompt(message: string, text: string): unknown;
}

export interface App {
  start(): void;
  evaluateAnswers(values: unknown, scroll?: boolean): DecisionRecord | null;
  getCurrentDecision(): DecisionRecord | null;
}

export interface AppFactory {
  createApp(dependencies: AppDependencies): App;
}

declare global {
  var module: {exports: unknown} | undefined;
  function require(path: string): unknown;
  var ML_CONFIG: Config;
  var ML_DECISION: DecisionEngine;
  var SHOULD_I_USE_ML_MODEL: ModelArtifact;
  var ML_CONTENT: Content;
  var ML_DIAGNOSTICS: Diagnostics;
  var ML_URL_STATE: UrlState;
  var ML_SHARING: Sharing;
  var ML_VIEW: ViewFactory;
  var ML_APP: AppFactory;
}
