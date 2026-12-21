#![no_std]

use soroban_sdk::{contract, contractevent, contractimpl, symbol_short, Env, Symbol};

const COUNTER: Symbol = symbol_short!("counter");

#[contract]
pub struct Counter;

#[contractevent(data_format = "single-value")]
pub struct Increment {
    pub value: u32,
}

#[contractimpl]
impl Counter {
    pub fn get(env: Env) -> u32 {
        env.storage()
            .persistent()
            .get(&COUNTER)
            .expect("counter not initialized")
    }

    // Deliberately unrestricted so either local test actor can reset the fixture.
    pub fn set(env: Env, value: u32) {
        env.storage().persistent().set(&COUNTER, &value);
    }

    pub fn increment(env: Env) -> u32 {
        let value = Self::get(env.clone())
            .checked_add(1)
            .expect("counter overflow");
        Self::set(env.clone(), value);
        Increment { value }.publish(&env);
        value
    }
}
