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

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{EnvTestConfig, Events as _},
        vec, Env, IntoVal,
    };

    fn test_env() -> Env {
        Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        })
    }

    #[test]
    fn enable_execute_and_disable() {
        let env = test_env();
        let id = env.register(Gate, ());
        let client = GateClient::new(&env, &id);

        client.set_enabled(&1);
        assert_eq!(client.is_enabled(), 1);
        assert_eq!(client.execute(), 1);
        assert_eq!(
            env.events().all(),
            vec![
                &env,
                (
                    id,
                    (symbol_short!("executed"),).into_val(&env),
                    1u32.into_val(&env)
                )
            ]
        );

        client.set_enabled(&0);
        assert_eq!(client.is_enabled(), 0);
    }

    #[test]
    #[should_panic(expected = "feature disabled")]
    fn execute_when_disabled_panics() {
        let env = test_env();
        let id = env.register(Gate, ());
        let client = GateClient::new(&env, &id);
        client.set_enabled(&0);
        client.execute();
    }

    #[test]
    #[should_panic(expected = "flag must be 0 or 1")]
    fn invalid_flag_panics() {
        let env = test_env();
        let id = env.register(Gate, ());
        GateClient::new(&env, &id).set_enabled(&2);
    }

    #[test]
    #[should_panic(expected = "flag not initialized")]
    fn is_enabled_before_init_panics() {
        let env = test_env();
        let id = env.register(Gate, ());
        GateClient::new(&env, &id).is_enabled();
    }
}
