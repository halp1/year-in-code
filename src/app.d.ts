declare global {
	namespace App {
		interface Locals {
			user: { id: number; login: string } | null;
			sessionToken: string | undefined;
		}
	}
}

export {};
