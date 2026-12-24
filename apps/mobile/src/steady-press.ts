type SteadyPress = (
  onPress: () => void,
  disabled: boolean,
) => ((view: unknown) => void) | undefined;

/** On phones the system follows a pressed button by itself; see steady-press.web.ts. */
export const useSteadyPress: SteadyPress = () => undefined;
