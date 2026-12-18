<?php

namespace Tests\Unit;

use App\Services\InventoryService;
use PHPUnit\Framework\TestCase;

class InventoryQuantityTest extends TestCase
{
    public function test_non_positive_quantities_cannot_modify_stock(): void
    {
        $inventory = new InventoryService;
        $this->assertFalse($inventory->reserveStock('store', 'variant', -1));
        $this->assertFalse($inventory->reserveStock('store', 'variant', 0));
        $this->expectException(\InvalidArgumentException::class);
        $inventory->releaseStock('store', 'variant', -1);
    }
}
