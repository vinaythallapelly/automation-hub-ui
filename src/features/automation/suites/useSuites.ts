import { useQuery }
from '@tanstack/react-query';

import { getSuites }
from './suiteApi';

export function useSuites() {

    return useQuery({

        queryKey: ['suites'],

        queryFn: getSuites
    });
}