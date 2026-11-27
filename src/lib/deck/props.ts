import type { DeckData } from './types.ts';

/** Every card gets the same props and uses what it needs. */
export interface CardProps {
	data: DeckData;
	/** The owner's own deck, as opposed to the public share. */
	owner: boolean;
	login: string;
	reposUrl?: string;
	go: (index: number) => void;
}
