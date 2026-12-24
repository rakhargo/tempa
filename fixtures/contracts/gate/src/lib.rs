#![no_std]

use soroban_sdk::{contract, contractevent, contractimpl, symbol_short, Env, Symbol};

const ENABLED: Symbol = symbol_short!("enabled");

#[contract]
pub struct Gate;

#[contractevent(data_format = "single-value")]
pub struct Executed {
    pub state: u32,
}

#[contractimpl]
impl Gate {
    pub fn is_enabled(env: Env) -> u32 {
        env.storage()
            .persistent()
            .get(&ENABLED)
            .expect("flag not initialized")
    }

    // Deliberately unrestricted so either local test actor can toggle or reset the fixture.
    pub fn set_enabled(env: Env, flag: u32) {
        assert!(flag <= 1, "flag must be 0 or 1");
        env.storage().persistent().set(&ENABLED, &flag);
    }

    pub fn execute(env: Env) -> u32 {
        let state = Self::is_enabled(env.clone());
        assert!(state == 1, "feature disabled");
        Executed { state }.publish(&env);
        state
    }
}
