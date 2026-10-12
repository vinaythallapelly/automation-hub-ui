import { useState } from "react";
import { AutomationRun } from "../models/automation";

const INITIAL_STATE: AutomationRun = {

    orders: []

};

export default function useAutomation() {

    const [automation, setAutomation] =
        useState<AutomationRun>(INITIAL_STATE);

    return {

        automation,

        setAutomation

    };

}