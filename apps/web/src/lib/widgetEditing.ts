export type WidgetEditingState = {
  value: string;
  focused: boolean;
  composing: boolean;
  submitted: string;
  pendingVersion: number;
  resetVersion: number;
};

export function widgetEditingState(value: string, resetVersion = 0): WidgetEditingState {
  return {value,focused:false,composing:false,submitted:value,pendingVersion:0,resetVersion};
}

export function widgetEditingNeedsCommit(state: WidgetEditingState) {
  return !state.composing && state.value!==state.submitted;
}

export function widgetEditingCommitted(state: WidgetEditingState, version: number): WidgetEditingState {
  return {...state,submitted:state.value,pendingVersion:version};
}

// A Worker may still be returning an older keystroke, or normalize the latest
// value. Accept its result only after editing ends and that submission is acked.
export function syncWidgetEditing(state: WidgetEditingState, value: string, ackVersion: number, resetVersion: number) {
  if (state.resetVersion!==resetVersion) return widgetEditingState(value,resetVersion);
  if (state.focused || state.composing || state.pendingVersion>ackVersion) return state;
  if (state.value===value && state.pendingVersion===0 && state.submitted===value) return state;
  return {...state,value,submitted:value,pendingVersion:0};
}

export function widgetEditingValue(type: string, value: string): string | number {
  if (type!=='number') return value;
  return value.trim() && Number.isFinite(Number(value)) ? Number(value) : '';
}
