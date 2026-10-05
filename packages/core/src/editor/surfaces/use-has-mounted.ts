import { useEffect, useState } from 'react';

/** False through the server render and the first client render, so nothing reads the DOM before it exists. */
export const useHasMounted = (): boolean => {
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  return hasMounted;
};
