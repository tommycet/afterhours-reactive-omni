.PHONY: deps build test-local test origin book reactive harness ui live-proof test-tools

export PATH := $(HOME)/.foundry/bin:$(PATH)

deps:
	@if [ ! -d vendor/reactive-lib-omni ]; then git clone https://github.com/Reactive-Network/reactive-lib-omni.git vendor/reactive-lib-omni; fi
	@if [ ! -d vendor/openzeppelin-contracts ]; then git clone https://github.com/OpenZeppelin/openzeppelin-contracts.git vendor/openzeppelin-contracts; fi
	@if [ ! -d vendor/forge-std ]; then git clone https://github.com/foundry-rs/forge-std.git vendor/forge-std; fi
	@git -C vendor/reactive-lib-omni checkout 3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8
	@git -C vendor/openzeppelin-contracts fetch --depth 1 origin tag v5.5.0
	@git -C vendor/openzeppelin-contracts checkout fcbae5394ae8ad52d8e580a3477db99814b9d565
	@git -C vendor/forge-std checkout 15b2df92a05d4d2f76a06653872fefb287e0e01c

build:
	forge build

test-local: build
	forge test
	bun harness/run.ts --all --seed 0xA17E
	node --test tools/correlation.test.mjs tools/timing.test.mjs

test: test-local

origin:
	forge test --match-contract ReferenceSessionTest -vv


test-tools:
	node --test tools/correlation.test.mjs tools/timing.test.mjs
book:
	forge test --match-contract 'SessionMathTest|SessionBookTest' -vv

reactive:
	forge test --match-contract 'SessionContinuityReactiveTest|LifecycleTest' -vv

harness:
	bun harness/run.ts --all --seed 0xA17E

ui:
	bun run build

live-proof:
	bun tools/measure.mjs
