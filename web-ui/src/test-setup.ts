import { setRetryDelays } from "./api";

// Retries in tests happen at once, not after real waits.
setRetryDelays([0, 0]);
